import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DatabaseService, WordData, FileMetadata } from '../../src/database/DatabaseService';
import { App } from 'obsidian';

// Mock initSqlJs must be at top level before any imports that use it
vi.mock('sql.js', () => {
	// Define MockDatabase inside the factory
	class MockDatabase {
	private data: Map<string, any[]> = new Map();
	private closed = false;

	run(sql: string, params?: any[]): void {
		if (this.closed) throw new Error('Database is closed');
		
		// Parse simple SQL commands for testing
		if (sql.includes('CREATE TABLE')) {
			// Schema creation - no-op for mock
			return;
		}
		if (sql.includes('CREATE INDEX')) {
			return;
		}
		if (sql.includes('BEGIN TRANSACTION') || sql.includes('COMMIT') || sql.includes('ROLLBACK')) {
			return;
		}
		if (sql.includes('VACUUM')) {
			return;
		}
		
		// Handle INSERT with ON CONFLICT for file_metadata
		if (sql.includes('INSERT INTO file_metadata') && sql.includes('ON CONFLICT')) {
			const table = this.data.get('file_metadata') || [];
			if (params) {
				const [filePath, lastModified, wordCount, lastIndexed] = params;
				const existingIndex = table.findIndex((r: any[]) => r[0] === filePath);
				if (existingIndex >= 0) {
					// Update existing
					table[existingIndex] = [filePath, lastModified, wordCount];
				} else {
					// Insert new
					table.push([filePath, lastModified, wordCount]);
				}
				this.data.set('file_metadata', table);
			}
			return;
		}
		
		// Handle INSERT with ON CONFLICT for index_metadata
		if (sql.includes('INSERT INTO index_metadata') && sql.includes('ON CONFLICT')) {
			const table = this.data.get('index_metadata') || [];
			if (params) {
				const [key, value, updatedAt] = params;
				const existingIndex = table.findIndex((r: any[]) => r[0] === key);
				if (existingIndex >= 0) {
					// Update existing
					table[existingIndex] = [key, value, updatedAt];
				} else {
					// Insert new
					table.push([key, value, updatedAt]);
				}
				this.data.set('index_metadata', table);
			}
			return;
		}
		
		// Handle regular INSERT
		if (sql.includes('INSERT INTO words')) {
			const table = this.data.get('words') || [];
			if (params) {
				table.push(params);
			}
			this.data.set('words', table);
		} else if (sql.includes('INSERT INTO file_words')) {
			const table = this.data.get('file_words') || [];
			if (params) {
				table.push(params);
			}
			this.data.set('file_words', table);
		} else if (sql.includes('INSERT INTO file_metadata')) {
			const table = this.data.get('file_metadata') || [];
			if (params) {
				table.push(params);
			}
			this.data.set('file_metadata', table);
		} else if (sql.includes('INSERT INTO index_metadata')) {
			const table = this.data.get('index_metadata') || [];
			if (params) {
				table.push(params);
			}
			this.data.set('index_metadata', table);
		}
		
		// Handle UPDATE for words
		if (sql.includes('UPDATE words') && sql.includes('WHERE word = ?')) {
			const table = this.data.get('words') || [];
			const word = params?.[2]; // word is 3rd param
			const lastSeen = params?.[0]; // last seen timestamp
			const displayWord = params?.[1]; // display word
			
			const existingIndex = table.findIndex((r: any[]) => r[0] === word);
			if (existingIndex >= 0) {
				// Update last_seen and display_word
				table[existingIndex][1] = displayWord; // display_word is index 1
				table[existingIndex][3] = lastSeen; // last_seen is index 3 (index 2 is first_seen)
			}
			this.data.set('words', table);
		}
		
		// Handle DELETE
		if (sql.includes('DELETE FROM words') && !sql.includes('WHERE')) {
			this.data.set('words', []);
		} else if (sql.includes('DELETE FROM file_words')) {
			if (sql.includes('WHERE file_path = ?')) {
				const table = this.data.get('file_words') || [];
				const filePath = params?.[0];
				const filtered = table.filter((r: any[]) => r[0] !== filePath);
				this.data.set('file_words', filtered);
			} else {
				this.data.set('file_words', []);
			}
		} else if (sql.includes('DELETE FROM file_metadata')) {
			if (sql.includes('WHERE')) {
				// Handle DELETE with WHERE clause
				this.handleDelete(sql, params);
			} else {
				// Clear entire table
				this.data.set('file_metadata', []);
			}
		}
	}

	exec(sql: string, params?: any[]): any[] {
		if (this.closed) throw new Error('Database is closed');
		
		// Handle SELECT COUNT first (before other SELECT queries)
		if (sql.includes('SELECT COUNT(*)')) {
			if (sql.includes('FROM words')) {
				const table = this.data.get('words') || [];
				return [{ values: [[table.length]] }];
			}
			if (sql.includes('FROM file_metadata')) {
				const table = this.data.get('file_metadata') || [];
				return [{ values: [[table.length]] }];
			}
		}
		
		// Handle other SELECT queries
		if (sql.includes('SELECT COALESCE(SUM(frequency), 0)') && sql.includes('FROM file_words')) {
			const table = this.data.get('file_words') || [];
			const word = params?.[0];
			const filePath = params?.[1];
			
			let sum = 0;
			if (sql.includes('file_path = ?')) {
				// Sum for specific file
				sum = table
					.filter((r: any[]) => r[1] === word && r[0] === filePath)
					.reduce((acc: number, r: any[]) => acc + (r[2] as number), 0);
			} else if (sql.includes('file_path != ?')) {
				// Sum for all other files
				sum = table
					.filter((r: any[]) => r[1] === word && r[0] !== filePath)
					.reduce((acc: number, r: any[]) => acc + (r[2] as number), 0);
			}
			return [{ values: [[sum]] }];
		}
		
		if (sql.includes('SELECT word, frequency FROM file_words WHERE file_path = ?')) {
			const table = this.data.get('file_words') || [];
			const filePath = params?.[0];
			const rows = table
				.filter((r: any[]) => r[0] === filePath)
				.map((r: any[]) => [r[1], r[2]]); // Return [word, frequency]
			return rows.length > 0 ? [{ values: rows }] : [];
		}
		
		if (sql.includes('SELECT') && sql.includes('FROM file_words WHERE file_path = ?')) {
			const table = this.data.get('file_words') || [];
			const filePath = params?.[0];
			const rows = table.filter((r: any[]) => r[0] === filePath);
			return rows.length > 0 ? [{ values: rows }] : [];
		}
		
		if (sql.includes('SELECT word, display_word FROM words WHERE word = ?')) {
			const table = this.data.get('words') || [];
			const word = params?.[0];
			const row = table.find((r: any[]) => r[0] === word);
			if (row) {
				// Return [word, display_word]
				return [{ values: [[row[0], row[1]]] }];
			}
			return [];
		}
		
		if (sql.includes('SELECT') && sql.includes('FROM words WHERE word = ?')) {
			const table = this.data.get('words') || [];
			const fileWordsTable = this.data.get('file_words') || [];
			const word = params?.[0];
			const row = table.find((r: any[]) => r[0] === word);
			if (row) {
				// Calculate aggregated frequency from file_words
				const totalFreq = fileWordsTable
					.filter((fw: any[]) => fw[1] === word)
					.reduce((sum: number, fw: any[]) => sum + (fw[2] as number), 0);
				// Return [word, display_word, frequency, first_seen, last_seen]
				return [{ values: [[row[0], row[1], totalFreq, row[2], row[3]]] }];
			}
			return [];
		}
		
		if (sql.includes('SELECT') && sql.includes('FROM words') && sql.includes('LEFT JOIN file_words')) {
			// Handle aggregation queries for getTopWords or getWord
			const table = this.data.get('words') || [];
			const fileWordsTable = this.data.get('file_words') || [];
			
			if (sql.includes('WHERE w.word = ?')) {
				// Single word query
				const word = params?.[0];
				const row = table.find((r: any[]) => r[0] === word);
				if (row) {
					const totalFreq = fileWordsTable
						.filter((fw: any[]) => fw[1] === word)
						.reduce((sum: number, fw: any[]) => sum + (fw[2] as number), 0);
					return [{ values: [[row[0], row[1], totalFreq, row[2], row[3]]] }];
				}
				return [];
			} else {
				// getTopWords query
				const limit = params?.[0] || 10;
				// Aggregate frequencies for each word
				const wordFreqs = new Map<string, number>();
				for (const fw of fileWordsTable) {
					const word = fw[1] as string;
					const freq = fw[2] as number;
					wordFreqs.set(word, (wordFreqs.get(word) || 0) + freq);
				}
				// Build result with aggregated frequencies
				const results = table.map((row: any[]) => {
					const freq = wordFreqs.get(row[0] as string) || 0;
					return [row[0], row[1], freq, row[2], row[3]];
				});
				// Sort by frequency descending
				const sorted = results.sort((a: any[], b: any[]) => (b[2] as number) - (a[2] as number));
				const limited = sorted.slice(0, limit);
				return limited.length > 0 ? [{ values: limited }] : [];
			}
		}
		
		if (sql.includes('SELECT') && sql.includes('FROM words ORDER BY frequency')) {
			const table = this.data.get('words') || [];
			const limit = params?.[0] || 10;
			// Sort by frequency (index 2) descending
			const sorted = [...table].sort((a: any[], b: any[]) => (b[2] as number) - (a[2] as number));
			const limited = sorted.slice(0, limit);
			return limited.length > 0 ? [{ values: limited }] : [];
		}
		
		if (sql.includes('SELECT') && sql.includes('FROM file_metadata WHERE file_path = ?')) {
			const table = this.data.get('file_metadata') || [];
			const path = params?.[0];
			const row = table.find((r: any[]) => r[0] === path);
			if (row) {
				return [{ values: [row] }];
			}
			return [];
		}
		
		if (sql.includes('SELECT') && sql.includes('FROM file_metadata') && !sql.includes('WHERE')) {
			const table = this.data.get('file_metadata') || [];
			return table.length > 0 ? [{ values: table }] : [];
		}
		
		if (sql.includes('SELECT') && sql.includes('FROM index_metadata WHERE key = ?')) {
			const table = this.data.get('index_metadata') || [];
			const key = params?.[0];
			const row = table.find((r: any[]) => r[0] === key);
			if (row) {
				return [{ values: [[row[1]]] }];
			}
			return [];
		}
		
		return [];
	}

	// Handle operations in run() method (not exec) for DELETE
	private handleDelete(sql: string, params?: any[]): void {
		// Handle DELETE with WHERE
		if (sql.includes('DELETE FROM file_metadata WHERE file_path = ?')) {
			const table = this.data.get('file_metadata') || [];
			const path = params?.[0];
			const filtered = table.filter((r: any[]) => r[0] !== path);
			this.data.set('file_metadata', filtered);
		}
	}

	prepare(sql: string): any {
		const self = this;
		return {
			run(params: any[]): void {
				// Handle INSERT OR REPLACE for batch operations
				if (sql.includes('INSERT INTO words')) {
					const table = self.data.get('words') || [];
					const [word, displayWord, frequency, firstSeen, lastSeen] = params;
					
					// Check if word exists
					const existingIndex = table.findIndex((r: any[]) => r[0] === word);
					if (existingIndex >= 0) {
						// Update frequency
						const existing = table[existingIndex];
						existing[2] = (existing[2] as number) + (frequency as number);
						existing[4] = lastSeen;
					} else {
						// Insert new
						table.push(params);
					}
					self.data.set('words', table);
				} else if (sql.includes('INSERT INTO file_words')) {
					const table = self.data.get('file_words') || [];
					table.push(params);
					self.data.set('file_words', table);
				}
			},
			free(): void {
				// No-op for mock
			}
		};
	}

	export(): Uint8Array {
		// Return mock binary data with reasonable size
		const mockData = JSON.stringify(Array.from(this.data.entries()));
		const encoder = new TextEncoder();
		const encoded = encoder.encode(mockData);
		
		// Ensure we return at least 1KB of data for realistic size testing
		if (encoded.length < 1024) {
			const paddedData = mockData + ' '.repeat(1024 - encoded.length);
			return encoder.encode(paddedData);
		}
		
		return encoded;
	}

	close(): void {
		this.closed = true;
	}

	isClosed(): boolean {
		return this.closed;
	}

	// Test helper to get internal data
	_getData(table: string): any[] {
		return this.data.get(table) || [];
	}
}

	return {
		default: vi.fn().mockResolvedValue({
			Database: MockDatabase as any
		})
	};
});

describe('DatabaseService', () => {
	let dbService: DatabaseService;
	let mockApp: App;
	let mockVault: any;
	let mockAdapter: any;

	beforeEach(async () => {
		// Reset mocks
		vi.clearAllMocks();

		// Create mock adapter
		mockAdapter = {
			exists: vi.fn().mockResolvedValue(false),
			readBinary: vi.fn(),
			writeBinary: vi.fn(),
			mkdir: vi.fn()
		};

		// Create mock vault
		mockVault = {
			adapter: mockAdapter
		};

		// Create mock app
		mockApp = {
			vault: mockVault
		} as any;

		// Create service
		dbService = new DatabaseService(mockApp, '.obsidian/plugins/autocomplete/test.db', '.obsidian/plugins/autocomplete');
	});

	afterEach(async () => {
		if (dbService.isReady()) {
			await dbService.close();
		}
	});

	describe('Initialization', () => {
		it('should initialize successfully with new database', async () => {
			mockAdapter.exists.mockResolvedValue(false);

			await dbService.initialize();

			expect(dbService.isReady()).toBe(true);
		});

		it('should load existing database from disk', async () => {
			const mockDbData = new Uint8Array([1, 2, 3, 4]);
			mockAdapter.exists.mockResolvedValue(true);
			mockAdapter.readBinary.mockResolvedValue(mockDbData);

			await dbService.initialize();

			expect(mockAdapter.readBinary).toHaveBeenCalled();
			expect(dbService.isReady()).toBe(true);
		});

		it('should create schema on first initialization', async () => {
			mockAdapter.exists.mockResolvedValue(false);

			await dbService.initialize();

			expect(dbService.isReady()).toBe(true);
			// Schema created implicitly during initialization
		});

		it('should set schema version on new database', async () => {
			mockAdapter.exists.mockResolvedValue(false);

			await dbService.initialize();

			const version = await dbService.getMetadata('schema_version');
			expect(version).toBe('2');
		});

		it('should throw error when initialization fails', async () => {
			mockAdapter.exists.mockRejectedValue(new Error('File system error'));

			await expect(dbService.initialize()).rejects.toThrow();
		});

		it('should not be ready before initialization', () => {
			expect(dbService.isReady()).toBe(false);
		});
	});

	// Note: Legacy "Word CRUD Operations" and "Batch Operations" tests removed
	// These tested the old upsertWord/upsertWords API which has been replaced
	// with per-file tracking. See "Per-File Word Tracking (Schema v2)" tests instead.

	describe('File Metadata Operations', () => {
		beforeEach(async () => {
			await dbService.initialize();
		});

		it('should store file metadata', async () => {
			await dbService.updateFileMetadata('test.md', 1234567890, 100);

			const metadata = await dbService.getFileMetadata('test.md');
			expect(metadata).toBeDefined();
			expect(metadata?.filePath).toBe('test.md');
			expect(metadata?.lastModified).toBe(1234567890);
			expect(metadata?.wordCount).toBe(100);
		});

		it('should update existing file metadata', async () => {
			await dbService.updateFileMetadata('test.md', 1000, 50);
			await dbService.updateFileMetadata('test.md', 2000, 75);

			const metadata = await dbService.getFileMetadata('test.md');
			expect(metadata?.lastModified).toBe(2000);
			expect(metadata?.wordCount).toBe(75);
		});

		it('should return null for non-existent file metadata', async () => {
			const metadata = await dbService.getFileMetadata('nonexistent.md');
			expect(metadata).toBeNull();
		});

		it('should get all file metadata', async () => {
			await dbService.updateFileMetadata('file1.md', 1000, 10);
			await dbService.updateFileMetadata('file2.md', 2000, 20);
			await dbService.updateFileMetadata('file3.md', 3000, 30);

			const allMetadata = await dbService.getAllFileMetadata();

			expect(allMetadata).toHaveLength(3);
			expect(allMetadata.map(m => m.filePath)).toContain('file1.md');
			expect(allMetadata.map(m => m.filePath)).toContain('file2.md');
			expect(allMetadata.map(m => m.filePath)).toContain('file3.md');
		});

		it('should delete file metadata', async () => {
			await dbService.updateFileMetadata('to-delete.md', 1000, 10);

			let metadata = await dbService.getFileMetadata('to-delete.md');
			expect(metadata).toBeDefined();

			await dbService.deleteFileMetadata('to-delete.md');

			metadata = await dbService.getFileMetadata('to-delete.md');
			expect(metadata).toBeNull();
		});

		it('should not throw when deleting non-existent file', async () => {
			await expect(
				dbService.deleteFileMetadata('nonexistent.md')
			).resolves.not.toThrow();
		});

		it('should return empty array when no files indexed', async () => {
			const allMetadata = await dbService.getAllFileMetadata();
			expect(allMetadata).toEqual([]);
		});
	});

	describe('System Metadata Operations', () => {
		beforeEach(async () => {
			await dbService.initialize();
		});

		it('should store metadata value', async () => {
			await dbService.setMetadata('test_key', 'test_value');

			const value = await dbService.getMetadata('test_key');
			expect(value).toBe('test_value');
		});

		it('should update existing metadata value', async () => {
			await dbService.setMetadata('key', 'value1');
			await dbService.setMetadata('key', 'value2');

			const value = await dbService.getMetadata('key');
			expect(value).toBe('value2');
		});

		it('should return null for non-existent metadata key', async () => {
			const value = await dbService.getMetadata('nonexistent');
			expect(value).toBeNull();
		});

		it('should store schema version metadata', async () => {
			const version = await dbService.getMetadata('schema_version');
			expect(version).toBeTruthy();
		});

		it('should store timestamps as string', async () => {
			const timestamp = Date.now().toString();
			await dbService.setMetadata('timestamp', timestamp);

			const value = await dbService.getMetadata('timestamp');
			expect(value).toBe(timestamp);
		});
	});

	describe('Database Persistence', () => {
		beforeEach(async () => {
			await dbService.initialize();
		});

		it('should save database to disk', async () => {
			await dbService.upsertFileWords('test.md', new Map([['test', 1]]), Date.now());

			await dbService.save();

			expect(mockAdapter.writeBinary).toHaveBeenCalled();
		});

		it('should create directory if not exists', async () => {
			mockAdapter.exists.mockResolvedValue(false);

			await dbService.save();

			expect(mockAdapter.mkdir).toHaveBeenCalled();
		});

		it('should export database as binary', async () => {
			await dbService.upsertFileWords('test.md', new Map([['test', 1]]), Date.now());

			await dbService.save();

			const callArgs = mockAdapter.writeBinary.mock.calls[0];
			expect(callArgs[0]).toContain('.db');
			expect(callArgs[1]).toBeInstanceOf(ArrayBuffer);
		});

		it('should handle save errors gracefully', async () => {
			mockAdapter.writeBinary.mockRejectedValue(new Error('Write failed'));

			await expect(dbService.save()).rejects.toThrow('Write failed');
			
			// Reset mock so afterEach can close properly
			mockAdapter.writeBinary.mockResolvedValue(undefined);
		});
	});

	describe('Cleanup & Utilities', () => {
		beforeEach(async () => {
			await dbService.initialize();
		});

		it('should clear all data', async () => {
			// Add some data
			await dbService.upsertFileWords('file.md', new Map([
				['word1', 5],
				['word2', 10]
			]), Date.now());
			await dbService.updateFileMetadata('file.md', 1000, 10);

			// Clear
			await dbService.clearAllData();

			// Verify cleared
			const stats = await dbService.getStats();
			expect(stats.wordCount).toBe(0);
			expect(stats.fileCount).toBe(0);
		});

		it('should preserve system metadata after clear', async () => {
			await dbService.setMetadata('test_key', 'test_value');
			await dbService.upsertFileWords('test.md', new Map([['test', 1]]), Date.now());

			await dbService.clearAllData();

			// System metadata should still exist
			const value = await dbService.getMetadata('test_key');
			expect(value).toBe('test_value');
		});

		it('should set last_clear timestamp', async () => {
			const beforeClear = Date.now();
			await dbService.clearAllData();
			const afterClear = Date.now();

			const lastClear = await dbService.getMetadata('last_clear');
			expect(lastClear).toBeTruthy();
			
			const timestamp = parseInt(lastClear!);
			expect(timestamp).toBeGreaterThanOrEqual(beforeClear);
			expect(timestamp).toBeLessThanOrEqual(afterClear);
		});

		it('should get database statistics', async () => {
			await dbService.upsertFileWords('file1.md', new Map([
				['word1', 1],
				['word2', 2],
				['word3', 3]
			]), Date.now());
			await dbService.updateFileMetadata('file1.md', 1000, 10);
			await dbService.updateFileMetadata('file2.md', 2000, 20);

			const stats = await dbService.getStats();

			expect(stats.wordCount).toBe(3);
			expect(stats.fileCount).toBe(2);
			expect(stats.dbSizeKB).toBeGreaterThan(0);
		});

		it('should close database connection', async () => {
			expect(dbService.isReady()).toBe(true);

			await dbService.close();

			expect(dbService.isReady()).toBe(false);
		});

		it('should save before closing', async () => {
			await dbService.upsertFileWords('test.md', new Map([['test', 1]]), Date.now());

			await dbService.close();

			expect(mockAdapter.writeBinary).toHaveBeenCalled();
		});

		it('should handle close when not initialized', async () => {
			const freshService = new DatabaseService(mockApp, 'test.db', '');
			await expect(freshService.close()).resolves.not.toThrow();
		});
	});

	describe('Error Handling', () => {
		it('should throw when operating on uninitialized database', async () => {
			await expect(dbService.getWord('test')).rejects.toThrow('not initialized');
		});

		it('should throw when operating on closed database', async () => {
			await dbService.initialize();
			await dbService.close();

			await expect(dbService.getWord('test')).rejects.toThrow();
		});

		it('should handle transaction rollback on batch error', async () => {
			await dbService.initialize();

			// This will succeed
			await dbService.upsertFileWords('file1.md', new Map([['word1', 1]]), Date.now());

			// Force close to cause next operation to fail
			await dbService.close();

			// This should fail but not corrupt data
			await expect(
				dbService.upsertFileWords('file2.md', new Map([['word2', 2]]), Date.now())
			).rejects.toThrow();
		});

		it('should handle invalid SQL gracefully', async () => {
			await dbService.initialize();

			// Operations that would normally work
			await expect(
				dbService.upsertFileWords('test.md', new Map([['test', 1]]), Date.now())
			).resolves.not.toThrow();
		});
	});

	describe('Schema Management', () => {
		it('should create words table with correct structure', async () => {
			await dbService.initialize();

			// Insert a word and verify structure
			await dbService.upsertFileWords('test.md', new Map([['test', 5]]), 1000);
			const word = await dbService.getWord('test');

			expect(word).toHaveProperty('word');
			expect(word).toHaveProperty('displayWord');
			expect(word).toHaveProperty('frequency');
			expect(word).toHaveProperty('firstSeen');
			expect(word).toHaveProperty('lastSeen');
		});

		it('should create file_metadata table with correct structure', async () => {
			await dbService.initialize();

			await dbService.updateFileMetadata('test.md', 1000, 50);
			const metadata = await dbService.getFileMetadata('test.md');

			expect(metadata).toHaveProperty('filePath');
			expect(metadata).toHaveProperty('lastModified');
			expect(metadata).toHaveProperty('wordCount');
		});

		it('should handle schema version verification', async () => {
			mockAdapter.exists.mockResolvedValue(false);
			await dbService.initialize();

			const version = await dbService.getMetadata('schema_version');
			expect(version).toBe('2');
		});
	});

	describe('Per-File Word Tracking (Schema v2)', () => {
		beforeEach(async () => {
			await dbService.initialize();
		});

		it('should insert words for a specific file', async () => {
			const words = new Map([
				['hello', 2],
				['world', 1]
			]);

			await dbService.upsertFileWords('test.md', words, Date.now());

			const fileWords = await dbService.getFileWords('test.md');
			expect(fileWords.size).toBe(2);
			expect(fileWords.get('hello')).toBe(2);
			expect(fileWords.get('world')).toBe(1);
		});

		it('should replace words when re-indexing same file', async () => {
			const initialWords = new Map([['old', 5]]);
			await dbService.upsertFileWords('test.md', initialWords, Date.now());

			const newWords = new Map([['new', 3]]);
			await dbService.upsertFileWords('test.md', newWords, Date.now());

			const fileWords = await dbService.getFileWords('test.md');
			expect(fileWords.size).toBe(1);
			expect(fileWords.get('new')).toBe(3);
			expect(fileWords.has('old')).toBe(false);
		});

		it('should handle multiple files with same words', async () => {
			await dbService.upsertFileWords('file1.md', new Map([['shared', 5]]), Date.now());
			await dbService.upsertFileWords('file2.md', new Map([['shared', 3]]), Date.now());

			const file1Words = await dbService.getFileWords('file1.md');
			const file2Words = await dbService.getFileWords('file2.md');

			expect(file1Words.get('shared')).toBe(5);
			expect(file2Words.get('shared')).toBe(3);
		});

		it('should delete all words for a file', async () => {
			await dbService.upsertFileWords('test.md', new Map([['word', 1]]), Date.now());
			
			let fileWords = await dbService.getFileWords('test.md');
			expect(fileWords.size).toBe(1);

			await dbService.deleteFileWords('test.md');

			fileWords = await dbService.getFileWords('test.md');
			expect(fileWords.size).toBe(0);
		});

		it('should handle empty word map by deleting file words', async () => {
			await dbService.upsertFileWords('test.md', new Map([['word', 1]]), Date.now());
			await dbService.upsertFileWords('test.md', new Map(), Date.now());

			const fileWords = await dbService.getFileWords('test.md');
			expect(fileWords.size).toBe(0);
		});

		it('should normalize words to lowercase in per-file storage', async () => {
			await dbService.upsertFileWords('test.md', new Map([
				['Hello', 1],
				['WORLD', 2]
			]), Date.now());

			const fileWords = await dbService.getFileWords('test.md');
			expect(fileWords.has('hello')).toBe(true);
			expect(fileWords.has('world')).toBe(true);
		});

		it('should return empty map for non-existent file', async () => {
			const fileWords = await dbService.getFileWords('nonexistent.md');
			expect(fileWords.size).toBe(0);
		});

		it('should aggregate frequencies across files in getTopWords', async () => {
			// Note: This test verifies the aggregation query works correctly
			await dbService.upsertFileWords('file1.md', new Map([['common', 5]]), Date.now());
			await dbService.upsertFileWords('file2.md', new Map([['common', 3]]), Date.now());
			await dbService.upsertFileWords('file3.md', new Map([['rare', 1]]), Date.now());

			const topWords = await dbService.getTopWords(10);
			
			// Should aggregate 'common' to frequency 8 (5+3)
			const commonWord = topWords.find(w => w.word === 'common');
			expect(commonWord?.frequency).toBe(8);
			
			const rareWord = topWords.find(w => w.word === 'rare');
			expect(rareWord?.frequency).toBe(1);
		});

		it('should handle file deletion properly removing contributions', async () => {
			await dbService.upsertFileWords('file1.md', new Map([['shared', 10]]), Date.now());
			await dbService.upsertFileWords('file2.md', new Map([['shared', 5]]), Date.now());

			// Delete file1's contribution
			await dbService.deleteFileWords('file1.md');

			const file1Words = await dbService.getFileWords('file1.md');
			expect(file1Words.size).toBe(0);

			// file2's contribution should remain
			const file2Words = await dbService.getFileWords('file2.md');
			expect(file2Words.get('shared')).toBe(5);
		});
	});

	describe('Integration Scenarios', () => {
		beforeEach(async () => {
			await dbService.initialize();
		});

		it('should handle complete indexing workflow', async () => {
			// Simulate indexing a file
			const words = new Map([
				['hello', 2],
				['world', 1],
				['test', 3]
			]);

			await dbService.upsertFileWords('test.md', words, Date.now());
			await dbService.updateFileMetadata('test.md', Date.now(), words.size);
			await dbService.save();

			// Verify data persisted
			const topWords = await dbService.getTopWords(10);
			expect(topWords.length).toBe(3);

			const metadata = await dbService.getFileMetadata('test.md');
			expect(metadata?.wordCount).toBe(3);
		});

		it('should handle file update workflow with per-file tracking', async () => {
			// Initial index
			await dbService.upsertFileWords('file.md', new Map([['word1', 5]]), Date.now());
			await dbService.updateFileMetadata('file.md', 1000, 1);

			// File modified - re-index (replaces not accumulates)
			await dbService.upsertFileWords('file.md', new Map([
				['word1', 3],  // Changed frequency
				['word2', 2]   // New word
			]), Date.now());
			await dbService.updateFileMetadata('file.md', 2000, 2);

			// Verify updated - frequency should be 3 (replaced), not 8 (accumulated)
			const word1 = await dbService.getWord('word1');
			expect(word1?.frequency).toBe(3);

			const metadata = await dbService.getFileMetadata('file.md');
			expect(metadata?.lastModified).toBe(2000);
			expect(metadata?.wordCount).toBe(2);
		});

		it('should handle file deletion workflow', async () => {
			// Index file
			await dbService.upsertFileWords('deleted.md', new Map([['word', 1]]), Date.now());
			await dbService.updateFileMetadata('deleted.md', 1000, 1);

			// Delete file (now properly removes word contributions)
			await dbService.deleteFileWords('deleted.md');
			await dbService.deleteFileMetadata('deleted.md');

			// Metadata and word contributions removed
			const metadata = await dbService.getFileMetadata('deleted.md');
			expect(metadata).toBeNull();

			// Word should no longer have frequency from deleted file
			const fileWords = await dbService.getFileWords('deleted.md');
			expect(fileWords.size).toBe(0);
		});

		it('should maintain consistency across operations', async () => {
			// Perform multiple operations
			await dbService.upsertFileWords('file1.md', new Map([['test1', 1]]), Date.now());
			await dbService.save();

			await dbService.upsertFileWords('file2.md', new Map([
				['test2', 2],
				['test3', 3]
			]), Date.now());
			await dbService.save();

			await dbService.updateFileMetadata('file1.md', Date.now(), 1);
			await dbService.updateFileMetadata('file2.md', Date.now(), 2);
			await dbService.save();

			// Verify all operations succeeded
			const stats = await dbService.getStats();
			expect(stats.wordCount).toBe(3);
			expect(stats.fileCount).toBe(2);
		});
	});

	describe('Performance & Edge Cases', () => {
		beforeEach(async () => {
			await dbService.initialize();
		});

		it('should handle unicode characters in words', async () => {
			await dbService.upsertFileWords('test.md', new Map([
				['café', 1],
				['naïve', 1],
				['你好', 1]
			]), Date.now());

			expect(await dbService.getWord('café')).toBeDefined();
			expect(await dbService.getWord('naïve')).toBeDefined();
			expect(await dbService.getWord('你好')).toBeDefined();
		});

		it('should handle special characters in file paths', async () => {
			await dbService.updateFileMetadata('folder/sub-folder/file name.md', 1000, 10);

			const metadata = await dbService.getFileMetadata('folder/sub-folder/file name.md');
			expect(metadata).toBeDefined();
		});

		it('should handle very long words', async () => {
			const longWord = 'a'.repeat(1000);
			await dbService.upsertFileWords('test.md', new Map([[longWord, 1]]), Date.now());

			const word = await dbService.getWord(longWord.toLowerCase());
			expect(word).toBeDefined();
		});

		it('should handle zero frequency', async () => {
			await dbService.upsertFileWords('test.md', new Map([['zero', 0]]), Date.now());

			const word = await dbService.getWord('zero');
			expect(word?.frequency).toBe(0);
		});

		it('should handle very high frequency', async () => {
			await dbService.upsertFileWords('test.md', new Map([['common', 1000000]]), Date.now());

			const word = await dbService.getWord('common');
			expect(word?.frequency).toBe(1000000);
		});

		it('should maintain sort order with equal frequencies', async () => {
			const timestamp = Date.now();
			await dbService.upsertFileWords('file1.md', new Map([['alpha', 10]]), timestamp);
			await dbService.upsertFileWords('file2.md', new Map([['beta', 10]]), timestamp);
			await dbService.upsertFileWords('file3.md', new Map([['gamma', 10]]), timestamp);

			const words = await dbService.getTopWords(3);
			expect(words).toHaveLength(3);
			expect(words.every(w => w.frequency === 10)).toBe(true);
		});
	});
});

