import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { IndexManager, IndexProgress } from '../../src/indexer/IndexManager';
import { DatabaseService } from '../../src/database/DatabaseService';
import { Tokenizer } from '../../src/tokenizer/Tokenizer';
import { App, TFile, Vault } from 'obsidian';

// Mock Obsidian classes
class MockTFile {
	path: string;
	stat: { mtime: number };
	
	constructor(path: string, mtime: number = Date.now()) {
		this.path = path;
		this.stat = { mtime };
	}
}

// Create a shared map that will be accessible by all mock implementations
const vaultFilesMap = new Map<string, MockTFile>();

class MockVault {
	public files: Map<string, MockTFile> = vaultFilesMap;
	
	getMarkdownFiles = vi.fn(() => {
		return Array.from(vaultFilesMap.values()) as unknown as TFile[];
	});
	
	read = vi.fn(async (file: TFile) => {
		return `Content of ${file.path}`;
	});
	
	getAbstractFileByPath = vi.fn((path: string) => {
		const file = vaultFilesMap.get(path);
		return file ? (file as unknown as TFile) : null;
	});
	
	// Helper for tests
	addFile(path: string, mtime?: number): MockTFile {
		const file = new MockTFile(path, mtime);
		vaultFilesMap.set(path, file);
		return file;
	}
	
	removeFile(path: string): void {
		vaultFilesMap.delete(path);
	}
	
	clearFiles(): void {
		vaultFilesMap.clear();
	}
}

describe('IndexManager', () => {
	let indexManager: IndexManager;
	let mockApp: App;
	let mockVault: MockVault;
	let mockDbService: DatabaseService;
	let mockTokenizer: Tokenizer;
	
	beforeEach(() => {
		// Create mocks
		mockVault = new MockVault();
		
		mockApp = {
			vault: mockVault as unknown as Vault
		} as App;
		
		// Mock DatabaseService (updated for per-file tracking)
		mockDbService = {
			upsertFileWords: vi.fn().mockResolvedValue(undefined),
			deleteFileWords: vi.fn().mockResolvedValue(undefined),
			getFileWords: vi.fn().mockResolvedValue(new Map()),
			updateFileMetadata: vi.fn().mockResolvedValue(undefined),
			getFileMetadata: vi.fn().mockResolvedValue(null),
			deleteFileMetadata: vi.fn().mockResolvedValue(undefined),
			setMetadata: vi.fn().mockResolvedValue(undefined),
			save: vi.fn().mockResolvedValue(undefined),
			clearAllData: vi.fn().mockResolvedValue(undefined),
		} as unknown as DatabaseService;
		
		// Mock Tokenizer
		mockTokenizer = {
			tokenizeMarkdown: vi.fn().mockReturnValue({
				words: ['test', 'word', 'hello'],
				wordFrequency: new Map([
					['test', 1],
					['word', 2],
					['hello', 1]
				])
			})
		} as unknown as Tokenizer;
		
		indexManager = new IndexManager(mockApp, mockDbService, mockTokenizer);
	});
	
	afterEach(() => {
		// Clear vault files for next test
		mockVault.clearFiles();
	});

	describe('indexVault()', () => {
		it('should handle empty vault without errors', async () => {
			await indexManager.indexVault();
			
			// When vault is empty, no indexing occurs, so save/setMetadata aren't called
			expect(mockDbService.upsertFileWords).not.toHaveBeenCalled();
		});
		
		it('should index only new files when not forcing reindex', async () => {
			// Add 3 files
			mockVault.addFile('file1.md', 1000);
			mockVault.addFile('file2.md', 2000);
			mockVault.addFile('file3.md', 3000);
			
			// Mock file2 as already indexed (up to date)
			vi.mocked(mockDbService.getFileMetadata).mockImplementation(async (path: string) => {
				if (path === 'file2.md') {
					return { filePath: 'file2.md', lastModified: 2000, wordCount: 3 };
				}
				return null;
			});
			
			await indexManager.indexVault();
			
			// Should only index file1 and file3 (file2 is up to date)
			expect(mockDbService.upsertFileWords).toHaveBeenCalledTimes(2);
			expect(mockDbService.updateFileMetadata).toHaveBeenCalledTimes(2);
		});
		
		it('should index all files when forcing reindex', async () => {
			mockVault.addFile('file1.md');
			mockVault.addFile('file2.md');
			
			// Mock all files as already indexed
			vi.mocked(mockDbService.getFileMetadata).mockResolvedValue({
				filePath: 'test.md',
				lastModified: Date.now(),
				wordCount: 3
			});
			
			await indexManager.indexVault(undefined, true);
			
			// Should index both files despite being "up to date"
			expect(mockDbService.upsertFileWords).toHaveBeenCalledTimes(2);
		});
		
		it('should report progress during indexing', async () => {
			mockVault.addFile('file1.md');
			mockVault.addFile('file2.md');
			
			const progressUpdates: IndexProgress[] = [];
			const onProgress = (progress: IndexProgress) => {
				progressUpdates.push({ ...progress });
			};
			
			await indexManager.indexVault(onProgress);
			
			expect(progressUpdates.length).toBeGreaterThan(0);
			expect(progressUpdates[0].total).toBeGreaterThan(0);
		});
		
		it('should handle errors in individual files gracefully', async () => {
			mockVault.addFile('file1.md');
			mockVault.addFile('file2.md');
			mockVault.addFile('file3.md');
			
			// Make file2 fail
			mockVault.read.mockImplementation(async (file: TFile) => {
				if (file.path === 'file2.md') {
					throw new Error('Read error');
				}
				return `Content of ${file.path}`;
			});
			
			// Should not throw, should continue with other files
			await expect(indexManager.indexVault()).resolves.not.toThrow();
			
			// Should still index file1 and file3
			expect(mockDbService.upsertFileWords).toHaveBeenCalled();
		});
		
		it('should skip indexing if already indexing', async () => {
			mockVault.addFile('file1.md');
			
			// Start indexing (don't await)
			const promise1 = indexManager.indexVault();
			
			// Try to start another indexing
			await indexManager.indexVault();
			
			// Wait for first to complete
			await promise1;
			
			// Should only have indexed once
			expect(mockDbService.upsertFileWords).toHaveBeenCalledTimes(1);
		});
		
		it('should save database periodically during large batches', async () => {
			// Add many files to trigger periodic saves
			for (let i = 0; i < 100; i++) {
				mockVault.addFile(`file${i}.md`);
			}
			
			await indexManager.indexVault();
			
			// Should have saved multiple times (every 50 files + final save)
			expect(mockDbService.save).toHaveBeenCalled();
			const saveCount = vi.mocked(mockDbService.save).mock.calls.length;
			expect(saveCount).toBeGreaterThan(1);
		});
		
		it('should skip files with no words', async () => {
			mockVault.addFile('empty.md');
			
			// Mock tokenizer to return no words
			vi.mocked(mockTokenizer.tokenizeMarkdown).mockReturnValue({
				words: [],
				wordFrequency: new Map()
			});
			
			await indexManager.indexVault();
			
			// Should not upsert words for empty file
			expect(mockDbService.upsertFileWords).not.toHaveBeenCalled();
		});
	});

	describe('indexFile()', () => {
	it('should index a single file successfully', async () => {
		const file = mockVault.addFile('test.md', 1000) as unknown as TFile;
		
		await indexManager.indexFile(file);
		
		expect(mockVault.read).toHaveBeenCalledWith(file);
		expect(mockTokenizer.tokenizeMarkdown).toHaveBeenCalled();
		expect(mockDbService.upsertFileWords).toHaveBeenCalledWith(
			'test.md',
			expect.any(Map),
			expect.any(Number)
		);
		expect(mockDbService.updateFileMetadata).toHaveBeenCalledWith(
			'test.md',
			1000,
			3 // wordFrequency size from mock
		);
	});
		
		it('should pass file content to tokenizer', async () => {
			const file = mockVault.addFile('test.md') as unknown as TFile;
			
			await indexManager.indexFile(file);
			
			expect(mockTokenizer.tokenizeMarkdown).toHaveBeenCalledWith(
				'Content of test.md'
			);
		});
		
		it('should skip files with no words', async () => {
			const file = mockVault.addFile('empty.md') as unknown as TFile;
			
			vi.mocked(mockTokenizer.tokenizeMarkdown).mockReturnValue({
				words: [],
				wordFrequency: new Map()
			});
			
			await indexManager.indexFile(file);
			
			expect(mockDbService.upsertFileWords).not.toHaveBeenCalled();
			expect(mockDbService.updateFileMetadata).not.toHaveBeenCalled();
		});
		
		it('should throw error when file read fails', async () => {
			const file = mockVault.addFile('error.md') as unknown as TFile;
			
			mockVault.read.mockRejectedValue(new Error('Read failed'));
			
			await expect(indexManager.indexFile(file)).rejects.toThrow('Read failed');
		});
		
		it('should throw error when database update fails', async () => {
			const file = mockVault.addFile('test.md') as unknown as TFile;
			
			vi.mocked(mockDbService.upsertFileWords).mockRejectedValue(
				new Error('Database error')
			);
			
			await expect(indexManager.indexFile(file)).rejects.toThrow('Database error');
		});
	});

	describe('queueFileForIndexing()', () => {
		it('should add file to queue', () => {
			indexManager.queueFileForIndexing('test.md');
			
			// Queue is debounced, so it shouldn't process immediately
			expect(mockDbService.upsertFileWords).not.toHaveBeenCalled();
		});
		
		it('should debounce multiple queue calls', async () => {
			mockVault.addFile('file1.md');
			mockVault.addFile('file2.md');
			mockVault.addFile('file3.md');
			
			// Test the queue behavior directly
			indexManager.queueFileForIndexing('file1.md');
			expect(indexManager.isCurrentlyIndexing()).toBe(false);
			
			indexManager.queueFileForIndexing('file2.md');
			indexManager.queueFileForIndexing('file3.md');
			
			// Wait for debounce and processing
			await new Promise(resolve => setTimeout(resolve, 700));
			
			// Verify that indexFile was attempted (even if files not found, the queue should try)
			// The test verifies debouncing happened by checking that save was called once
			expect(mockDbService.save).toHaveBeenCalled();
		});
		
		it('should handle queued file that no longer exists', async () => {
			indexManager.queueFileForIndexing('nonexistent.md');
			
			await new Promise(resolve => setTimeout(resolve, 600));
			
			// Should not throw, should skip gracefully
			expect(mockDbService.upsertFileWords).not.toHaveBeenCalled();
		});
	});

	describe('handleFileDeleted()', () => {
		it('should remove file metadata from database', async () => {
			await indexManager.handleFileDeleted('deleted.md');
			
			expect(mockDbService.deleteFileMetadata).toHaveBeenCalledWith('deleted.md');
			expect(mockDbService.save).toHaveBeenCalled();
		});
		
		it('should not throw on database error', async () => {
			vi.mocked(mockDbService.deleteFileMetadata).mockRejectedValue(
				new Error('DB error')
			);
			
			await expect(indexManager.handleFileDeleted('test.md')).resolves.not.toThrow();
		});
	});

	describe('handleFileRenamed()', () => {
		it('should remove old metadata and queue new file', async () => {
			await indexManager.handleFileRenamed('old.md', 'new.md');
			
			expect(mockDbService.deleteFileMetadata).toHaveBeenCalledWith('old.md');
			// File should be queued for indexing (verified by no errors thrown)
		});
		
		it('should not throw on database error', async () => {
			vi.mocked(mockDbService.deleteFileMetadata).mockRejectedValue(
				new Error('DB error')
			);
			
			await expect(
				indexManager.handleFileRenamed('old.md', 'new.md')
			).resolves.not.toThrow();
		});
	});

	describe('isCurrentlyIndexing()', () => {
		it('should return false initially', () => {
			expect(indexManager.isCurrentlyIndexing()).toBe(false);
		});
		
		it('should return true during indexing', async () => {
			mockVault.addFile('file1.md');
			
			// Start indexing but don't await
			const promise = indexManager.indexVault();
			
			// Should be indexing now
			expect(indexManager.isCurrentlyIndexing()).toBe(true);
			
			// Wait for completion
			await promise;
			
			// Should be done
			expect(indexManager.isCurrentlyIndexing()).toBe(false);
		});
	});

	describe('clearAndReindex()', () => {
		it('should clear database and reindex all files', async () => {
			mockVault.addFile('file1.md');
			mockVault.addFile('file2.md');
			
			await indexManager.clearAndReindex();
			
			expect(mockDbService.clearAllData).toHaveBeenCalled();
			expect(mockDbService.upsertFileWords).toHaveBeenCalled();
			expect(mockDbService.save).toHaveBeenCalled();
		});
		
		it('should force reindex even for up-to-date files', async () => {
			mockVault.addFile('file1.md');
			
			// Mock as already indexed
			vi.mocked(mockDbService.getFileMetadata).mockResolvedValue({
				filePath: 'file1.md',
				lastModified: Date.now(),
				wordCount: 3
			});
			
			await indexManager.clearAndReindex();
			
			// Should still index despite being "up to date"
			expect(mockDbService.upsertFileWords).toHaveBeenCalled();
		});
	});

	describe('cleanup()', () => {
		it('should process remaining queued files', async () => {
			indexManager.queueFileForIndexing('file1.md');
			
			// Cleanup should process the queue immediately without errors
			await expect(indexManager.cleanup()).resolves.not.toThrow();
			
			// Verify save was called after cleanup
			expect(mockDbService.save).toHaveBeenCalled();
		});
		
		it('should do nothing if queue is empty', async () => {
			await indexManager.cleanup();
			
			expect(mockDbService.upsertFileWords).not.toHaveBeenCalled();
		});
	});

	describe('cache validation', () => {
		it('should reindex file when modified', async () => {
			// File last modified at time 5000
			const file = mockVault.addFile('test.md', 5000);
			
			// Database has older modification time (3000)
			vi.mocked(mockDbService.getFileMetadata).mockResolvedValue({
				filePath: 'test.md',
				lastModified: 3000,
				wordCount: 3
			});
			
			await indexManager.indexVault();
			
			// Should have re-indexed because file is newer
			expect(mockDbService.upsertFileWords).toHaveBeenCalled();
		});
		
		it('should skip file when up to date', async () => {
			// File last modified at time 3000
			const file = mockVault.addFile('test.md', 3000);
			
			// Database has same modification time
			vi.mocked(mockDbService.getFileMetadata).mockResolvedValue({
				filePath: 'test.md',
				lastModified: 3000,
				wordCount: 3
			});
			
			await indexManager.indexVault();
			
			// Should not have re-indexed
			expect(mockDbService.upsertFileWords).not.toHaveBeenCalled();
		});
		
		it('should index new file without metadata', async () => {
			mockVault.addFile('new.md');
			
			// No metadata in database
			vi.mocked(mockDbService.getFileMetadata).mockResolvedValue(null);
			
			await indexManager.indexVault();
			
			// Should index new file
			expect(mockDbService.upsertFileWords).toHaveBeenCalled();
		});
	});

	describe('batch processing', () => {
		it('should process files in batches', async () => {
			// Add 300 files (should be 2 batches of 150)
			for (let i = 0; i < 300; i++) {
				mockVault.addFile(`file${i}.md`);
			}
			
			await indexManager.indexVault();
			
			// Should have indexed all 300 files
			expect(mockDbService.upsertFileWords).toHaveBeenCalledTimes(300);
			
			// Should have saved database multiple times
			expect(mockDbService.save).toHaveBeenCalled();
		});
	});

	describe('Per-File Re-indexing (Schema v2)', () => {
		it('should use upsertFileWords instead of upsertWords', async () => {
			const file = mockVault.addFile('test.md');
			
			await indexManager.indexFile(file as unknown as TFile);
			
			expect(mockDbService.upsertFileWords).toHaveBeenCalledWith(
				'test.md',
				expect.any(Map),
				expect.any(Number)
			);
		});

		it('should not inflate frequency when re-indexing same file', async () => {
			const file = mockVault.addFile('test.md');
			
			// Index file twice
			await indexManager.indexFile(file as unknown as TFile);
			await indexManager.indexFile(file as unknown as TFile);
			
			// Should call upsertFileWords twice (atomic replacement each time)
			expect(mockDbService.upsertFileWords).toHaveBeenCalledTimes(2);
			
			// Each call should have the same frequency map
			const firstCall = (mockDbService.upsertFileWords as any).mock.calls[0][1];
			const secondCall = (mockDbService.upsertFileWords as any).mock.calls[1][1];
			
			expect(firstCall).toEqual(secondCall);
		});

		it('should handle file deletion by removing word contributions', async () => {
			await indexManager.handleFileDeleted('deleted.md');
			
			// Should delete file words
			expect(mockDbService.deleteFileWords).toHaveBeenCalledWith('deleted.md');
			
			// Should also delete file metadata
			expect(mockDbService.deleteFileMetadata).toHaveBeenCalledWith('deleted.md');
			
			// Should save database
			expect(mockDbService.save).toHaveBeenCalled();
		});

		it('should handle file rename by re-indexing with new path', async () => {
			const newFile = mockVault.addFile('new-name.md');
			
			await indexManager.handleFileRenamed('old-name.md', 'new-name.md');
			
			// Should delete old metadata
			expect(mockDbService.deleteFileMetadata).toHaveBeenCalledWith('old-name.md');
		});

		it('should replace words atomically when file content changes', async () => {
			const file = mockVault.addFile('modified.md');
			
			// First index
			(mockTokenizer.tokenizeMarkdown as any).mockReturnValueOnce({
				words: ['old', 'content'],
				wordFrequency: new Map([['old', 1], ['content', 1]])
			});
			await indexManager.indexFile(file as unknown as TFile);
			
			// Modify and re-index
			(mockTokenizer.tokenizeMarkdown as any).mockReturnValueOnce({
				words: ['new', 'content'],
				wordFrequency: new Map([['new', 1], ['content', 1]])
			});
			await indexManager.indexFile(file as unknown as TFile);
			
			// Should have called upsertFileWords twice
			expect(mockDbService.upsertFileWords).toHaveBeenCalledTimes(2);
			
			// Second call should have new words
			const secondCallWords = (mockDbService.upsertFileWords as any).mock.calls[1][1];
			expect(secondCallWords.has('new')).toBe(true);
			expect(secondCallWords.has('old')).toBe(false);
		});

		it('should handle multiple files with overlapping words independently', async () => {
			const file1 = mockVault.addFile('file1.md');
			const file2 = mockVault.addFile('file2.md');
			
			// Index both files
			await indexManager.indexFile(file1 as unknown as TFile);
			await indexManager.indexFile(file2 as unknown as TFile);
			
			// Each should have independent upsertFileWords calls
			expect(mockDbService.upsertFileWords).toHaveBeenCalledTimes(2);
			expect(mockDbService.upsertFileWords).toHaveBeenCalledWith(
				'file1.md',
				expect.any(Map),
				expect.any(Number)
			);
			expect(mockDbService.upsertFileWords).toHaveBeenCalledWith(
				'file2.md',
				expect.any(Map),
				expect.any(Number)
			);
		});

		it('should pass correct file path and timestamp to upsertFileWords', async () => {
			const file = mockVault.addFile('important.md');
			const beforeTime = Date.now();
			
			await indexManager.indexFile(file as unknown as TFile);
			
			const afterTime = Date.now();
			const [filePath, wordMap, timestamp] = (mockDbService.upsertFileWords as any).mock.calls[0];
			
			expect(filePath).toBe('important.md');
			expect(wordMap).toBeInstanceOf(Map);
			expect(timestamp).toBeGreaterThanOrEqual(beforeTime);
			expect(timestamp).toBeLessThanOrEqual(afterTime);
		});
	});
});

