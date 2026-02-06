import UFuzzy from '@leeoniya/ufuzzy';
import { DatabaseService, WordData } from '../database/DatabaseService';
import { WordUtils } from '../utils/WordUtils';

/**
 * Represents a suggestion with its match type
 */
export interface Suggestion {
	word: string;
	matchType: 'exact' | 'fuzzy';
	score: number;
}

/**
 * Utility class for case transformation operations
 * Follows Single Responsibility Principle
 */
class CaseTransformer {
	/**
	 * Transform a word to match the case pattern of a reference string
	 * Examples:
	 *   matchCase("hello", "Pyt") → "Hello"
	 *   matchCase("hello", "pyt") → "hello"
	 *   matchCase("hello", "PYT") → "HELLO"
	 */
	static matchCase(word: string, reference: string): string {
		if (!reference || reference.length === 0) return word;
		
		// Check pattern of reference
		const isAllCaps = reference === reference.toUpperCase() && reference !== reference.toLowerCase();
		const isCapitalized = reference[0] === reference[0].toUpperCase() && 
							   reference.slice(1) === reference.slice(1).toLowerCase();
		
		if (isAllCaps) {
			return word.toUpperCase();
		} else if (isCapitalized) {
			return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
		} else {
			return word.toLowerCase();
		}
	}
}

/**
 * Cache for top words (loaded in memory for fast access)
 */
export class WordCache {
	private topWords: Map<string, WordData> = new Map();
	private wordList: string[] = [];
	private maxCacheSize: number;

	constructor(maxCacheSize = 50000) {
		this.maxCacheSize = maxCacheSize;
	}

	/**
	 * Load top N words from database into cache
	 */
	async load(dbService: DatabaseService): Promise<void> {
		console.log('WordCache: Loading top words...');
		
		const words = await dbService.getTopWords(this.maxCacheSize);
		
		// Store in Map for O(1) lookup
		this.topWords.clear();
		this.wordList = [];
		
		for (const wordData of words) {
			this.topWords.set(wordData.word, wordData);
			this.wordList.push(wordData.word);
		}
		
		console.log(`WordCache: Loaded ${this.wordList.length} words into cache`);
	}

	/**
	 * Get word from cache
	 */
	get(word: string): WordData | undefined {
		return this.topWords.get(word);
	}

	/**
	 * Get all cached words as array (for fuzzy search)
	 */
	getWordList(): string[] {
		return this.wordList;
	}

	/**
	 * Check if cache is loaded
	 */
	isLoaded(): boolean {
		return this.wordList.length > 0;
	}

	/**
	 * Clear cache
	 */
	clear(): void {
		this.topWords.clear();
		this.wordList = [];
	}
}

/**
 * Service responsible for generating word suggestions using fuzzy matching
 */
export class WordSuggester {
	private dbService: DatabaseService;
	private wordCache: WordCache;
	private fuzzy: UFuzzy;
	private queryCache: Map<string, Suggestion[]> = new Map();
	private maxQueryCacheSize = 100;
	
	// Active file tracking (in-memory only)
	private activeFilePath: string | null = null;
	private activeFileWords: Map<string, number> = new Map();

	constructor(dbService: DatabaseService) {
		this.dbService = dbService;
		this.wordCache = new WordCache();
		
		// Initialize UFuzzy with appropriate options for word matching
		this.fuzzy = new UFuzzy({
			intraMode: 1,     // Fuzzy matching within words
			intraIns: 1,      // Allow insertions
			intraSub: 1,      // Allow substitutions
			intraTrn: 1,      // Allow transpositions
			intraDel: 1,      // Allow deletions
		});
	}

	/**
	 * Initialize suggester by loading word cache
	 */
	async initialize(): Promise<void> {
		console.log('WordSuggester: Initializing...');
		await this.wordCache.load(this.dbService);
		console.log('WordSuggester: Initialization complete');
	}

	/**
	 * Get suggestions for a partial word
	 */
	async getSuggestions(partialWord: string, maxResults = 10): Promise<Suggestion[]> {
		// Handle empty or very short queries
		if (!partialWord || partialWord.length === 0) {
			return [];
		}
		
		// Normalize input (lowercase for matching)
		const normalizedQuery = WordUtils.normalizeWord(partialWord);
		
		if (normalizedQuery.length === 0) {
			return [];
		}
		
		// Check query cache (cache stores with display case applied)
		const cacheKey = `${partialWord}:${maxResults}`;
		const cachedResult = this.queryCache.get(cacheKey);
		if (cachedResult) {
			return cachedResult;
		}
		
		// Ensure word cache is loaded
		if (!this.wordCache.isLoaded()) {
			console.warn('WordSuggester: Cache not loaded, initializing...');
			await this.initialize();
		}
		
		// Search in-memory cache using uFuzzy
		let results = this.searchInCache(normalizedQuery, maxResults);
		
		// If not enough results, try database fallback
		if (results.length < maxResults) {
			const dbResults = await this.searchInDatabase(normalizedQuery, maxResults - results.length);
			results = [...results, ...dbResults];
		}
		
		// Limit to maxResults
		results = results.slice(0, maxResults);
		
		// Apply case matching to match user's input
		results = this.applyCaseMatching(results, partialWord);
		
		// Cache the results
		this.queryCache.set(cacheKey, results);
		this.pruneQueryCache();
		
		return results;
	}

	/**
	 * Search using uFuzzy in cached word list
	 * Merges active file words with database words for immediate suggestions
	 * Returns exact matches first (sorted by frequency), then fuzzy matches
	 */
	private searchInCache(partialWord: string, maxResults: number): Suggestion[] {
		let wordList = this.wordCache.getWordList();
		
		// Merge active file words with cached words
		const activeFileWordsToAdd: string[] = [];
		for (const [word] of this.activeFileWords) {
			// Only add if not already in cache
			if (!this.wordCache.get(word)) {
				activeFileWordsToAdd.push(word);
			}
		}
		
		// Create enhanced word list if there are active file words
		if (activeFileWordsToAdd.length > 0) {
			wordList = [...wordList, ...activeFileWordsToAdd];
		}
		
		if (wordList.length === 0) {
			return [];
		}
		
		// Use uFuzzy to search
		const idxs = this.fuzzy.filter(wordList, partialWord);
		
		if (!idxs || idxs.length === 0) {
			return [];
		}
		
		// Get info for ranking (includes fuzzy scores)
		const info = this.fuzzy.info(idxs, wordList, partialWord);
		const order = this.fuzzy.sort(info, wordList, partialWord);
		
		// Separate exact matches from fuzzy matches
		const exactMatches: Suggestion[] = [];
		const fuzzyMatches: Suggestion[] = [];
		
		for (let i = 0; i < Math.min(order.length, maxResults * 3); i++) {
			const idx = order[i];
			const word = wordList[idxs[idx]];
			const normalizedWord = WordUtils.normalizeWord(word);
			
			// Get word data from cache or active file
			let wordData = this.wordCache.get(word);
			let frequency = wordData?.frequency || 0;
			let displayWord = wordData?.displayWord || word;
			
			// Check if word is in active file and merge/boost frequency
			const activeFreq = this.activeFileWords.get(normalizedWord);
			if (activeFreq) {
				// Active file frequency takes precedence if higher
				frequency = Math.max(frequency, activeFreq);
				// Use original word from active file as display word if not in cache
				if (!wordData) {
					displayWord = word;
				}
			}
			
			// Skip words with no frequency
			if (frequency === 0) {
				continue;
			}
			
			const isExactMatch = normalizedWord.startsWith(WordUtils.normalizeWord(partialWord));
			
			if (isExactMatch) {
				// Exact match: score by frequency only
				exactMatches.push({
					word: displayWord,
					matchType: 'exact',
					score: frequency
				});
			} else {
				// Fuzzy match: combine fuzzy rank with frequency
				const fuzzyRank = i; // Lower rank = better match
				const frequencyBoost = Math.log10(frequency + 1) * 10;
				const combinedScore = frequencyBoost - (fuzzyRank * 0.1);
				
				fuzzyMatches.push({
					word: displayWord,
					matchType: 'fuzzy',
					score: combinedScore
				});
			}
		}
		
		// Sort exact matches by frequency (descending)
		exactMatches.sort((a, b) => b.score - a.score);
		
		// Sort fuzzy matches by combined score (descending)
		fuzzyMatches.sort((a, b) => b.score - a.score);
		
		// Combine: exact matches first, then fuzzy matches
		const allMatches = [...exactMatches, ...fuzzyMatches];
		
		// Return top N suggestions
		return allMatches.slice(0, maxResults);
	}

	/**
	 * Search database for words not in cache
	 */
	private async searchInDatabase(partialWord: string, maxResults: number): Promise<Suggestion[]> {
		// This is a fallback for words not in the cache
		// In Phase 1, we rely primarily on cache, but this provides completeness
		
		// For now, we'll skip database fallback in Phase 1 since the cache
		// should contain the top 50k words which should be sufficient
		// This can be enhanced in future phases if needed
		
		return [];
	}

	/**
	 * Apply case matching to suggestions based on user's input
	 * Follows Single Responsibility Principle - encapsulates case transformation logic
	 */
	private applyCaseMatching(suggestions: Suggestion[], userInput: string): Suggestion[] {
		return suggestions.map(suggestion => ({
			...suggestion,
			word: CaseTransformer.matchCase(suggestion.word, userInput)
		}));
	}

	/**
	 * Set words from currently active file (in-memory only, not indexed yet)
	 * This allows immediate suggestions for newly typed words
	 */
	setActiveFileWords(filePath: string, words: Map<string, number>): void {
		this.activeFilePath = filePath;
		this.activeFileWords = new Map();
		
		// Normalize and store words
		for (const [word, freq] of words.entries()) {
			const normalized = WordUtils.normalizeWord(word);
			this.activeFileWords.set(normalized, freq);
		}
		
		// Clear query cache to reflect new words
		this.clearQueryCache();
		
		console.log(`WordSuggester: Set ${words.size} active file words for ${filePath}`);
	}

	/**
	 * Clear active file words
	 */
	clearActiveFileWords(): void {
		this.activeFilePath = null;
		this.activeFileWords.clear();
		this.clearQueryCache();
		console.log('WordSuggester: Cleared active file words');
	}

	/**
	 * Get the current active file path
	 */
	getActiveFilePath(): string | null {
		return this.activeFilePath;
	}

	/**
	 * Clear query cache
	 */
	clearQueryCache(): void {
		this.queryCache.clear();
	}

	/**
	 * Reload word cache (after re-indexing)
	 */
	async reloadCache(): Promise<void> {
		this.wordCache.clear();
		this.clearQueryCache();
		await this.wordCache.load(this.dbService);
		console.log('WordSuggester: Cache reloaded');
	}

	/**
	 * Manage query cache size using LRU
	 */
	private pruneQueryCache(): void {
		if (this.queryCache.size > this.maxQueryCacheSize) {
			// Remove oldest entries (first entries in Map are oldest)
			const entriesToRemove = this.queryCache.size - this.maxQueryCacheSize;
			let removed = 0;
			
			for (const key of this.queryCache.keys()) {
				if (removed >= entriesToRemove) break;
				this.queryCache.delete(key);
				removed++;
			}
		}
	}
}

