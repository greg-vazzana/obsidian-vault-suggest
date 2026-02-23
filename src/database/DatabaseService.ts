import initSqlJs, { Database, SqlJsStatic } from 'sql.js';
import { App, Notice } from 'obsidian';
import { WordUtils } from '../utils/WordUtils';

/**
 * Interface for word data stored in the database
 */
export interface WordData {
	word: string;
	displayWord: string;
	frequency: number;
	firstSeen: number;
	lastSeen: number;
}

/**
 * Interface for file metadata for cache invalidation
 */
export interface FileMetadata {
	filePath: string;
	lastModified: number;
	wordCount: number;
}

const SCHEMA_VERSION = '2';

/**
 * Service responsible for managing SQLite database operations
 * Handles word storage, retrieval, and cache invalidation
 */
export class DatabaseService {
	private db: Database | null = null;
	private SQL: SqlJsStatic | null = null;
	private dbPath: string;
	private pluginDir: string;
	private app: App;
	private isInitialized = false;

	constructor(app: App, dbPath: string, pluginDir: string) {
		this.app = app;
		this.dbPath = dbPath;
		this.pluginDir = pluginDir;
	}

	/**
	 * Initialize the database connection and create schema if needed
	 */
	async initialize(): Promise<void> {
		try {
			console.log('DatabaseService: Initializing sql.js...');
			
			// Load WASM — prefer bundled file (works offline on mobile + desktop),
			// fall back to CDN when the file isn't present (e.g. dev workflow).
			const wasmPath = `${this.pluginDir}/sql-wasm.wasm`;
			const wasmExists = await this.app.vault.adapter.exists(wasmPath);
			if (wasmExists) {
				const wasmBuffer = await this.app.vault.adapter.readBinary(wasmPath);
				this.SQL = await initSqlJs({ wasmBinary: wasmBuffer });
			} else {
				console.warn('DatabaseService: sql-wasm.wasm not found locally, loading from CDN');
				this.SQL = await initSqlJs({
					locateFile: (file) => `https://sql.js.org/dist/${file}`
				});
			}

			// Try to load existing database
			const exists = await this.app.vault.adapter.exists(this.dbPath);
			
			if (exists) {
				console.log('DatabaseService: Loading existing database...');
				const data = await this.app.vault.adapter.readBinary(this.dbPath);
				this.db = new this.SQL.Database(new Uint8Array(data));
				
				// Verify schema version
				await this.verifySchema();
			} else {
				console.log('DatabaseService: Creating new database...');
				this.db = new this.SQL.Database();
				this.createSchema();
				
				// Set initial schema version
				await this.setMetadata('schema_version', SCHEMA_VERSION);
				await this.setMetadata('created_at', Date.now().toString());
				
				// Save the new database
				await this.save();
			}
			
			this.isInitialized = true;
			console.log('DatabaseService: Initialization complete');
			
		} catch (error) {
			const msg = error instanceof Error ? error.message : String(error);
			console.error('DatabaseService: Failed to initialize', error);
			new Notice(`VaultSuggest DB error: ${msg}`, 10000);
			throw error;
		}
	}

	/**
	 * Verify schema version and handle migrations if needed
	 */
	private async verifySchema(): Promise<void> {
		const version = await this.getMetadata('schema_version');
		
		if (!version) {
			// Old database without version - create schema
			console.log('DatabaseService: No schema version found, creating schema...');
			this.createSchema();
			await this.setMetadata('schema_version', SCHEMA_VERSION);
		} else if (version !== SCHEMA_VERSION) {
			console.warn(`DatabaseService: Schema version mismatch (${version} vs ${SCHEMA_VERSION})`);
			// Future: Handle migrations here
		}
	}

	/**
	 * Create the database schema
	 * Schema Version 2: Per-file word frequency tracking
	 */
	private createSchema(): void {
		if (!this.db) throw new Error('Database not initialized');
		
		console.log('DatabaseService: Creating schema...');
		
		// Per-file word frequencies table (single source of truth)
		this.db.run(`
			CREATE TABLE IF NOT EXISTS file_words (
				file_path TEXT NOT NULL,
				word TEXT NOT NULL,
				frequency INTEGER NOT NULL,
				PRIMARY KEY (file_path, word)
			)
		`);
		
		// Index for fast aggregation by word
		this.db.run(`
			CREATE INDEX IF NOT EXISTS idx_file_words_word 
			ON file_words(word)
		`);
		
		// Index for fast lookup by file
		this.db.run(`
			CREATE INDEX IF NOT EXISTS idx_file_words_path 
			ON file_words(file_path)
		`);
		
		// Words table - stores word metadata (display form, timestamps)
		// Frequency is computed from file_words via aggregation
		this.db.run(`
			CREATE TABLE IF NOT EXISTS words (
				word TEXT PRIMARY KEY,
				display_word TEXT NOT NULL,
				first_seen INTEGER NOT NULL,
				last_seen INTEGER NOT NULL
			)
		`);
		
		// File metadata table - tracks indexed files for cache invalidation
		this.db.run(`
			CREATE TABLE IF NOT EXISTS file_metadata (
				file_path TEXT PRIMARY KEY,
				last_modified INTEGER NOT NULL,
				word_count INTEGER NOT NULL DEFAULT 0,
				last_indexed INTEGER NOT NULL
			)
		`);
		
		// Index for staleness checks
		this.db.run(`
			CREATE INDEX IF NOT EXISTS idx_file_metadata_modified 
			ON file_metadata(last_modified)
		`);
		
		// System metadata table
		this.db.run(`
			CREATE TABLE IF NOT EXISTS index_metadata (
				key TEXT PRIMARY KEY,
				value TEXT NOT NULL,
				updated_at INTEGER NOT NULL
			)
		`);
		
		console.log('DatabaseService: Schema created successfully');
	}

	/**
	 * Get the first row from SQL execution result, or null if no results
	 */
	private getFirstRow(result: any[]): any[] | null {
		if (result.length === 0 || result[0].values.length === 0) {
			return null;
		}
		return result[0].values[0];
	}

	/**
	 * Get a word and its aggregated frequency from the database
	 */
	async getWord(word: string): Promise<WordData | null> {
		if (!this.db) throw new Error('Database not initialized');
		
		const normalizedWord = WordUtils.normalizeWord(word);
		const result = this.db.exec(`
			SELECT w.word, w.display_word, COALESCE(SUM(fw.frequency), 0) as frequency, 
			       w.first_seen, w.last_seen
			FROM words w
			LEFT JOIN file_words fw ON w.word = fw.word
			WHERE w.word = ?
			GROUP BY w.word
		`, [normalizedWord]);
		
		const row = this.getFirstRow(result);
		if (!row) {
			return null;
		}
		return {
			word: row[0] as string,
			displayWord: row[1] as string,
			frequency: row[2] as number,
			firstSeen: row[3] as number,
			lastSeen: row[4] as number
		};
	}

	/**
	 * Get top N words by aggregated frequency across all files
	 */
	async getTopWords(limit: number): Promise<WordData[]> {
		if (!this.db) throw new Error('Database not initialized');
		
		const result = this.db.exec(`
			SELECT w.word, w.display_word, COALESCE(SUM(fw.frequency), 0) as frequency,
			       w.first_seen, w.last_seen
			FROM words w
			LEFT JOIN file_words fw ON w.word = fw.word
			GROUP BY w.word
			ORDER BY frequency DESC
			LIMIT ?
		`, [limit]);
		
		if (result.length === 0) {
			return [];
		}
		
		return result[0].values.map(row => ({
			word: row[0] as string,
			displayWord: row[1] as string,
			frequency: row[2] as number,
			firstSeen: row[3] as number,
			lastSeen: row[4] as number
		}));
	}

	/**
	 * Insert or update words for a specific file
	 * Replaces all words for the file atomically
	 */
	async upsertFileWords(
		filePath: string,
		words: Map<string, number>,
		timestamp: number
	): Promise<void> {
		if (!this.db) throw new Error('Database not initialized');
		if (words.size === 0) {
			// If no words, delete any existing entries for this file
			await this.deleteFileWords(filePath);
			return;
		}
		
		console.log(`DatabaseService: Upserting ${words.size} words for ${filePath}`);
		
		try {
			this.db.run('BEGIN TRANSACTION');
			
			// Step 1: Delete existing file_words entries for this file
			this.db.run('DELETE FROM file_words WHERE file_path = ?', [filePath]);
			
			// Step 2: Group variants by normalized form
			const wordVariants = new Map<string, Map<string, number>>();
			for (const [originalWord, freq] of words.entries()) {
				const normalized = WordUtils.normalizeWord(originalWord);
				if (!wordVariants.has(normalized)) {
					wordVariants.set(normalized, new Map());
				}
				wordVariants.get(normalized)!.set(originalWord, freq);
			}
			
		// Step 3: Insert new file_words entries
		const fileWordsStmt = this.db.prepare(
			'INSERT INTO file_words (file_path, word, frequency) VALUES (?, ?, ?)'
		);
		
		for (const [normalized, variants] of wordVariants.entries()) {
			const totalFreq = Array.from(variants.values()).reduce((a, b) => a + b, 0);
			fileWordsStmt.run([filePath, normalized, totalFreq]);
		}
		fileWordsStmt.free();
			
		// Step 4: Upsert word metadata
		// On conflict, update last_seen and conditionally update display_word
		for (const [normalized, variants] of wordVariants.entries()) {
			// Find most frequent variant in this file
			let mostFrequentVariant = '';
			let maxFreq = 0;
			for (const [variant, freq] of variants.entries()) {
				if (freq > maxFreq) {
					maxFreq = freq;
					mostFrequentVariant = variant;
				}
			}
			
			// Check if word exists
			const existing = this.db.exec(
				'SELECT word, display_word FROM words WHERE word = ?',
				[normalized]
			);
			
			const existingRow = this.getFirstRow(existing);
			if (!existingRow) {
				// New word - insert
				this.db.run(
					'INSERT INTO words (word, display_word, first_seen, last_seen) VALUES (?, ?, ?, ?)',
					[normalized, mostFrequentVariant, timestamp, timestamp]
				);
			} else {
				// Existing word - update last_seen and potentially display_word
				// Get total frequency for this word in this file vs other files
				const thisFileFreq = this.db.exec(
					'SELECT COALESCE(SUM(frequency), 0) as freq FROM file_words WHERE word = ? AND file_path = ?',
					[normalized, filePath]
				);
				const otherFilesFreq = this.db.exec(
					'SELECT COALESCE(SUM(frequency), 0) as freq FROM file_words WHERE word = ? AND file_path != ?',
					[normalized, filePath]
				);
				
				const thisFreq = this.getFirstRow(thisFileFreq)?.[0] as number || 0;
				const otherFreq = this.getFirstRow(otherFilesFreq)?.[0] as number || 0;
				
				// Use the variant from the file with higher total frequency
				const displayWord = thisFreq >= otherFreq ? mostFrequentVariant : (existingRow[1] as string);
				
				this.db.run(
					'UPDATE words SET last_seen = ?, display_word = ? WHERE word = ?',
					[timestamp, displayWord, normalized]
				);
			}
		}
			
			this.db.run('COMMIT');
			
			console.log(`DatabaseService: Successfully upserted words for ${filePath}`);
			
		} catch (error) {
			this.db?.run('ROLLBACK');
			console.error(`DatabaseService: Failed to upsert words for ${filePath}`, error);
			throw error;
		}
	}

	/**
	 * Delete all words associated with a file
	 */
	async deleteFileWords(filePath: string): Promise<void> {
		if (!this.db) throw new Error('Database not initialized');
		
		this.db.run('DELETE FROM file_words WHERE file_path = ?', [filePath]);
		console.log(`DatabaseService: Deleted all words for ${filePath}`);
	}

	/**
	 * Get all words for a specific file
	 */
	async getFileWords(filePath: string): Promise<Map<string, number>> {
		if (!this.db) throw new Error('Database not initialized');
		
		const result = this.db.exec(
			'SELECT word, frequency FROM file_words WHERE file_path = ?',
			[filePath]
		);
		
		const words = new Map<string, number>();
		
		if (result.length > 0) {
			for (const row of result[0].values) {
				words.set(row[0] as string, row[1] as number);
			}
		}
		
		return words;
	}

	/**
	 * Get file metadata for cache invalidation
	 */
	async getFileMetadata(filePath: string): Promise<FileMetadata | null> {
		if (!this.db) throw new Error('Database not initialized');
		
		const result = this.db.exec(
			'SELECT file_path, last_modified, word_count FROM file_metadata WHERE file_path = ?',
			[filePath]
		);
		
		const row = this.getFirstRow(result);
		if (!row) {
			return null;
		}
		return {
			filePath: row[0] as string,
			lastModified: row[1] as number,
			wordCount: row[2] as number
		};
	}

	/**
	 * Update file metadata after indexing
	 */
	async updateFileMetadata(filePath: string, lastModified: number, wordCount: number): Promise<void> {
		if (!this.db) throw new Error('Database not initialized');
		
		const timestamp = Date.now();
		
		this.db.run(`
			INSERT INTO file_metadata (file_path, last_modified, word_count, last_indexed)
			VALUES (?, ?, ?, ?)
			ON CONFLICT(file_path) DO UPDATE SET
				last_modified = excluded.last_modified,
				word_count = excluded.word_count,
				last_indexed = excluded.last_indexed
		`, [filePath, lastModified, wordCount, timestamp]);
	}

	/**
	 * Get all file metadata for checking what needs re-indexing
	 */
	async getAllFileMetadata(): Promise<FileMetadata[]> {
		if (!this.db) throw new Error('Database not initialized');
		
		const result = this.db.exec(
			'SELECT file_path, last_modified, word_count FROM file_metadata'
		);
		
		if (result.length === 0) {
			return [];
		}
		
		return result[0].values.map(row => ({
			filePath: row[0] as string,
			lastModified: row[1] as number,
			wordCount: row[2] as number
		}));
	}

	/**
	 * Remove file metadata when file is deleted
	 */
	async deleteFileMetadata(filePath: string): Promise<void> {
		if (!this.db) throw new Error('Database not initialized');
		
		this.db.run('DELETE FROM file_metadata WHERE file_path = ?', [filePath]);
		console.log(`DatabaseService: Deleted metadata for ${filePath}`);
	}

	/**
	 * Get metadata value (for schema version, last index time, etc.)
	 */
	async getMetadata(key: string): Promise<string | null> {
		if (!this.db) throw new Error('Database not initialized');
		
		const result = this.db.exec(
			'SELECT value FROM index_metadata WHERE key = ?',
			[key]
		);
		
		const row = this.getFirstRow(result);
		if (!row) {
			return null;
		}
		
		return row[0] as string;
	}

	/**
	 * Set metadata value
	 */
	async setMetadata(key: string, value: string): Promise<void> {
		if (!this.db) throw new Error('Database not initialized');
		
		const timestamp = Date.now();
		
		this.db.run(`
			INSERT INTO index_metadata (key, value, updated_at)
			VALUES (?, ?, ?)
			ON CONFLICT(key) DO UPDATE SET
				value = excluded.value,
				updated_at = excluded.updated_at
		`, [key, value, timestamp]);
	}

	/**
	 * Clear all data (for full re-index)
	 */
	async clearAllData(): Promise<void> {
		if (!this.db) throw new Error('Database not initialized');
		
		console.log('DatabaseService: Clearing all data');
		
		this.db.run('DELETE FROM file_words');
		this.db.run('DELETE FROM words');
		this.db.run('DELETE FROM file_metadata');
		// Keep index_metadata (schema version, etc.)
		
		// Vacuum to reclaim space
		this.db.run('VACUUM');
		
		await this.setMetadata('last_clear', Date.now().toString());
		
		console.log('DatabaseService: All data cleared');
	}

	/**
	 * Get database statistics
	 */
	async getStats(): Promise<{
		wordCount: number;
		fileCount: number;
		dbSizeKB: number;
	}> {
		if (!this.db) throw new Error('Database not initialized');
		
		const wordCountResult = this.db.exec('SELECT COUNT(*) FROM words');
		const fileCountResult = this.db.exec('SELECT COUNT(*) FROM file_metadata');
		
		const wordCount = this.getFirstRow(wordCountResult)?.[0] as number || 0;
		const fileCount = this.getFirstRow(fileCountResult)?.[0] as number || 0;
		
		// Estimate DB size
		const data = this.db.export();
		const dbSizeKB = Math.round(data.byteLength / 1024);
		
		return { wordCount, fileCount, dbSizeKB };
	}

	/**
	 * Persist database to disk
	 */
	async save(): Promise<void> {
		if (!this.db) throw new Error('Database not initialized');
		
		try {
			console.log('DatabaseService: Saving database to disk...');
			
			// Export database to binary
			const data = this.db.export();
			
			// Ensure directory exists
			const dirPath = this.dbPath.substring(0, this.dbPath.lastIndexOf('/'));
			if (!(await this.app.vault.adapter.exists(dirPath))) {
				await this.app.vault.adapter.mkdir(dirPath);
			}
			
			// Write to disk (create ArrayBuffer from Uint8Array)
			const buffer = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
			await this.app.vault.adapter.writeBinary(this.dbPath, buffer);
			
			console.log('DatabaseService: Database saved successfully');
			
		} catch (error) {
			console.error('DatabaseService: Failed to save database', error);
			new Notice('Failed to save autocomplete database');
			throw error;
		}
	}

	/**
	 * Close database connection
	 */
	async close(): Promise<void> {
		if (!this.db) return;
		
		try {
			// Save database before closing
			await this.save();
			
			// Close connection
			this.db.close();
			this.db = null;
			
			this.isInitialized = false;
			console.log('DatabaseService: Closed');
			
		} catch (error) {
			console.error('DatabaseService: Error during close', error);
			throw error;
		}
	}

	/**
	 * Check if database is initialized
	 */
	isReady(): boolean {
		return this.isInitialized && this.db !== null;
	}
}

