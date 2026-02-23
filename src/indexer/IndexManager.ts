import { App, TFile, Notice } from 'obsidian';
import { DatabaseService } from '../database/DatabaseService';
import { Tokenizer } from '../tokenizer/Tokenizer';

/**
 * Progress callback for indexing operations
 */
export interface IndexProgress {
	current: number;
	total: number;
	currentFile?: string;
}

/**
 * Configuration for batch processing
 */
const BATCH_SIZE = 150; // Files to process in one batch
const PROGRESS_INTERVAL = 10; // Report progress every N files
const QUEUE_DEBOUNCE_MS = 500; // Debounce queue processing
const SAVE_INTERVAL = 50; // Save database every N files

/**
 * Manages indexing of vault files and cache updates
 */
export class IndexManager {
	private app: App;
	private dbService: DatabaseService;
	private tokenizer: Tokenizer;
	private isIndexing = false;
	private indexQueue: Set<string> = new Set();
	private queueTimer: ReturnType<typeof setTimeout> | null = null;
	private onQueueProcessed?: () => Promise<void>;

	constructor(app: App, dbService: DatabaseService, tokenizer: Tokenizer) {
		this.app = app;
		this.dbService = dbService;
		this.tokenizer = tokenizer;
	}

	/**
	 * Set callback to be called after queue is processed
	 */
	setQueueProcessedCallback(callback: () => Promise<void>): void {
		this.onQueueProcessed = callback;
	}

	/**
	 * Perform initial index of vault
	 * Checks what files need indexing based on cache
	 */
	async indexVault(
		onProgress?: (progress: IndexProgress) => void,
		forceReindex = false
	): Promise<void> {
		if (this.isIndexing) {
			console.log('IndexManager: Already indexing, skipping');
			return;
		}
		
		console.log('IndexManager: Starting vault indexing...');
		this.isIndexing = true;

		try {
			// Get all markdown files in vault
			const allFiles = this.app.vault.getMarkdownFiles();
			console.log(`IndexManager: Found ${allFiles.length} markdown files`);
			
			if (onProgress) {
				onProgress({ current: 0, total: allFiles.length });
			}
			
			// Determine which files need indexing
			let filesToIndex: TFile[];
			
			if (forceReindex) {
				// Force re-index all files
				filesToIndex = allFiles;
				console.log('IndexManager: Force re-indexing all files');
			} else {
				// Filter files that need indexing (new or modified)
				filesToIndex = [];
				for (const file of allFiles) {
					if (await this.needsIndexing(file)) {
						filesToIndex.push(file);
					}
				}
				console.log(`IndexManager: ${filesToIndex.length} files need indexing`);
			}
			
			if (filesToIndex.length === 0) {
				console.log('IndexManager: No files need indexing');
				if (onProgress) {
					onProgress({ current: allFiles.length, total: allFiles.length });
				}
				return;
			}
			
			// Process files in batches
			let processedCount = 0;
			const totalToIndex = filesToIndex.length;
			
			for (let i = 0; i < filesToIndex.length; i += BATCH_SIZE) {
				const batch = filesToIndex.slice(i, Math.min(i + BATCH_SIZE, filesToIndex.length));
				
				console.log(`IndexManager: Processing batch ${Math.floor(i / BATCH_SIZE) + 1}, ${batch.length} files`);
				
				// Process each file in the batch
				for (const file of batch) {
					try {
						await this.indexFile(file);
						processedCount++;
						
						// Report progress periodically
						if (processedCount % PROGRESS_INTERVAL === 0 || processedCount === totalToIndex) {
							if (onProgress) {
								onProgress({
									current: processedCount,
									total: totalToIndex,
									currentFile: file.path
								});
							}
						}
						
						// Save database periodically to persist progress
						if (processedCount % SAVE_INTERVAL === 0) {
							await this.dbService.save();
						}
						
					} catch (error) {
						console.error(`IndexManager: Error indexing ${file.path}:`, error);
						// Continue with next file
					}
				}
			}
			
			// Final save after indexing
			await this.dbService.save();
			
			// Update metadata
			await this.dbService.setMetadata('last_index_time', Date.now().toString());
			await this.dbService.setMetadata('last_index_file_count', totalToIndex.toString());
			
			console.log(`IndexManager: Vault indexing complete. Processed ${processedCount}/${totalToIndex} files`);
			
			if (onProgress) {
				onProgress({ current: processedCount, total: totalToIndex });
			}
			
		} catch (error) {
			console.error('IndexManager: Fatal error during vault indexing:', error);
			new Notice('Failed to index vault. Check console for details.');
			throw error;
		} finally {
			this.isIndexing = false;
		}
	}

	/**
	 * Index a single file using per-file word tracking
	 * Re-indexing the same file replaces its contribution atomically
	 */
	async indexFile(file: TFile): Promise<void> {
		try {
			// Read file contents
			const content = await this.app.vault.read(file);
			
			// Extract words using tokenizer (with markdown handling)
			const result = this.tokenizer.tokenizeMarkdown(content);
			
			// Skip files with no words
			if (result.wordFrequency.size === 0) {
				console.log(`IndexManager: Skipping ${file.path} - no words found`);
				return;
			}
			
			// Get timestamp for word tracking
			const timestamp = Date.now();
			
			// Update database with per-file word frequencies
			// This atomically replaces the file's previous contribution
			await this.dbService.upsertFileWords(
				file.path,
				result.wordFrequency,
				timestamp
			);
			
			// Update file metadata for cache invalidation
			await this.dbService.updateFileMetadata(
				file.path,
				file.stat.mtime,
				result.wordFrequency.size
			);
			
			console.log(`IndexManager: Indexed ${file.path} - ${result.wordFrequency.size} unique words`);
			
		} catch (error) {
			// Log error but don't throw - let caller handle it
			console.error(`IndexManager: Failed to index file ${file.path}:`, error);
			throw error;
		}
	}

	/**
	 * Safely clear a timeout and return null
	 */
	private clearTimeoutSafely(timeout: NodeJS.Timeout | null): null {
		if (timeout) {
			clearTimeout(timeout);
		}
		return null;
	}

	/**
	 * Queue a file for indexing (debounced)
	 */
	queueFileForIndexing(filePath: string): void {
		// Add to queue
		this.indexQueue.add(filePath);
		console.log(`IndexManager: Queued ${filePath} for indexing`);
		
		// Clear existing timer
		this.queueTimer = this.clearTimeoutSafely(this.queueTimer);
		
		// Set new debounced timer
		this.queueTimer = setTimeout(() => {
			this.processQueue();
		}, QUEUE_DEBOUNCE_MS);
	}

	/**
	 * Process queued files
	 */
	private async processQueue(): Promise<void> {
		if (this.indexQueue.size === 0) {
			return;
		}
		
		console.log(`IndexManager: Processing queue with ${this.indexQueue.size} files`);
		
		// Get a copy of the queue and clear it
		const filePaths = Array.from(this.indexQueue);
		this.indexQueue.clear();
		
		// Clear timer
		this.queueTimer = this.clearTimeoutSafely(this.queueTimer);
		
		// Process each file
		for (const filePath of filePaths) {
			try {
				// Get the TFile object
				const file = this.app.vault.getAbstractFileByPath(filePath);
				
				if (!file || !(file instanceof TFile)) {
					console.warn(`IndexManager: File not found or not a file: ${filePath}`);
					continue;
				}
				
				// Index the file
				await this.indexFile(file);
				
			} catch (error) {
				console.error(`IndexManager: Error processing queued file ${filePath}:`, error);
				// Continue with next file
			}
		}
		
		// Save database after processing queue
		try {
			await this.dbService.save();
			console.log('IndexManager: Queue processed and database saved');
			
			// Notify that queue has been processed
			if (this.onQueueProcessed) {
				await this.onQueueProcessed();
			}
		} catch (error) {
			console.error('IndexManager: Error saving database after queue processing:', error);
		}
	}

	/**
	 * Handle file deletion
	 * Removes the file's word contributions from the database
	 */
	async handleFileDeleted(filePath: string): Promise<void> {
		try {
			console.log(`IndexManager: Handling deletion of ${filePath}`);
			
			// Remove file's word contributions
			await this.dbService.deleteFileWords(filePath);
			
			// Remove file metadata from database
			await this.dbService.deleteFileMetadata(filePath);
			
			// Save database
			await this.dbService.save();
			
			console.log(`IndexManager: Removed all data for deleted file ${filePath}`);
			
		} catch (error) {
			console.error(`IndexManager: Error handling file deletion for ${filePath}:`, error);
			// Don't throw - this is a background operation
		}
	}

	/**
	 * Handle file rename
	 */
	async handleFileRenamed(oldPath: string, newPath: string): Promise<void> {
		try {
			console.log(`IndexManager: Handling rename from ${oldPath} to ${newPath}`);
			
			// Remove old metadata
			await this.dbService.deleteFileMetadata(oldPath);
			
			// Queue the renamed file for re-indexing with new path
			// This ensures we have the correct path in metadata
			this.queueFileForIndexing(newPath);
			
			console.log(`IndexManager: Queued renamed file ${newPath} for re-indexing`);
			
		} catch (error) {
			console.error(`IndexManager: Error handling file rename from ${oldPath} to ${newPath}:`, error);
			// Don't throw - this is a background operation
		}
	}

	/**
	 * Get indexing status
	 */
	isCurrentlyIndexing(): boolean {
		return this.isIndexing;
	}

	/**
	 * Check if specific file needs indexing
	 */
	private async needsIndexing(file: TFile): Promise<boolean> {
		try {
			// Get file metadata from database
			const metadata = await this.dbService.getFileMetadata(file.path);
			
			// If no metadata exists, file is new and needs indexing
			if (!metadata) {
				return true;
			}
			
			// Compare modification times
			// If file has been modified since last index, needs re-indexing
			if (file.stat.mtime > metadata.lastModified) {
				return true;
			}
			
			// File is up to date
			return false;
			
		} catch (error) {
			console.error(`IndexManager: Error checking if ${file.path} needs indexing:`, error);
			// If we can't determine, assume it needs indexing to be safe
			return true;
		}
	}

	/**
	 * Clear all indexed data and re-index
	 */
	async clearAndReindex(onProgress?: (progress: IndexProgress) => void): Promise<void> {
		console.log('IndexManager: Clearing and re-indexing...');
		
		// Clear all database data
		await this.dbService.clearAllData();
		
		// Force re-index of entire vault
		await this.indexVault(onProgress, true);
		
		console.log('IndexManager: Clear and re-index complete');
	}

	/**
	 * Cleanup method to be called when plugin unloads
	 * Clears pending timers and processes remaining queue
	 */
	async cleanup(): Promise<void> {
		console.log('IndexManager: Cleaning up...');
		
		// Clear debounce timer
		this.queueTimer = this.clearTimeoutSafely(this.queueTimer);
		
		// Process any remaining files in queue
		if (this.indexQueue.size > 0) {
			console.log(`IndexManager: Processing ${this.indexQueue.size} remaining queued files`);
			await this.processQueue();
		}
		
		console.log('IndexManager: Cleanup complete');
	}
}

