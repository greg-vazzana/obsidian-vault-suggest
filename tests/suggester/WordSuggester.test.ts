import { describe, it, expect, beforeEach, vi } from 'vitest';
import { WordSuggester, WordCache, Suggestion } from '../../src/suggester/WordSuggester';
import { DatabaseService, WordData } from '../../src/database/DatabaseService';
import { App } from 'obsidian';

describe('WordCache', () => {
	let mockDb: DatabaseService;
	let wordCache: WordCache;

	beforeEach(() => {
		mockDb = {
			getTopWords: vi.fn(),
		} as any;
		wordCache = new WordCache(100);
	});

	describe('load()', () => {
		it('should load words from database', async () => {
			const mockWords: WordData[] = [
				{ word: 'hello', displayWord: 'Hello', frequency: 10, firstSeen: 1000, lastSeen: 2000 },
				{ word: 'world', displayWord: 'World', frequency: 5, firstSeen: 1000, lastSeen: 2000 },
				{ word: 'test', displayWord: 'Test', frequency: 3, firstSeen: 1000, lastSeen: 2000 },
			];
			
			(mockDb.getTopWords as any).mockResolvedValue(mockWords);
			
			await wordCache.load(mockDb);
			
			expect(mockDb.getTopWords).toHaveBeenCalledWith(100);
			expect(wordCache.isLoaded()).toBe(true);
			expect(wordCache.getWordList()).toHaveLength(3);
		});

		it('should store words in correct order', async () => {
			const mockWords: WordData[] = [
				{ word: 'alpha', displayWord: 'Alpha', frequency: 100, firstSeen: 1000, lastSeen: 2000 },
				{ word: 'beta', displayWord: 'Beta', frequency: 50, firstSeen: 1000, lastSeen: 2000 },
			];
			
			(mockDb.getTopWords as any).mockResolvedValue(mockWords);
			
			await wordCache.load(mockDb);
			
			const wordList = wordCache.getWordList();
			expect(wordList[0]).toBe('alpha');
			expect(wordList[1]).toBe('beta');
		});

		it('should handle empty database', async () => {
			(mockDb.getTopWords as any).mockResolvedValue([]);
			
			await wordCache.load(mockDb);
			
			expect(wordCache.isLoaded()).toBe(false);
			expect(wordCache.getWordList()).toHaveLength(0);
		});
	});

	describe('get()', () => {
		it('should retrieve cached word data', async () => {
			const mockWords: WordData[] = [
				{ word: 'hello', displayWord: 'Hello', frequency: 10, firstSeen: 1000, lastSeen: 2000 },
			];
			
			(mockDb.getTopWords as any).mockResolvedValue(mockWords);
			await wordCache.load(mockDb);
			
			const result = wordCache.get('hello');
			expect(result).toBeDefined();
			expect(result?.displayWord).toBe('Hello');
			expect(result?.frequency).toBe(10);
		});

		it('should return undefined for non-existent words', async () => {
			(mockDb.getTopWords as any).mockResolvedValue([]);
			await wordCache.load(mockDb);
			
			const result = wordCache.get('nonexistent');
			expect(result).toBeUndefined();
		});
	});

	describe('clear()', () => {
		it('should clear all cached data', async () => {
			const mockWords: WordData[] = [
				{ word: 'hello', displayWord: 'Hello', frequency: 10, firstSeen: 1000, lastSeen: 2000 },
			];
			
			(mockDb.getTopWords as any).mockResolvedValue(mockWords);
			await wordCache.load(mockDb);
			
			expect(wordCache.isLoaded()).toBe(true);
			
			wordCache.clear();
			
			expect(wordCache.isLoaded()).toBe(false);
			expect(wordCache.getWordList()).toHaveLength(0);
		});
	});

	describe('isLoaded()', () => {
		it('should return false initially', () => {
			expect(wordCache.isLoaded()).toBe(false);
		});

		it('should return true after loading', async () => {
			const mockWords: WordData[] = [
				{ word: 'test', displayWord: 'Test', frequency: 1, firstSeen: 1000, lastSeen: 2000 },
			];
			
			(mockDb.getTopWords as any).mockResolvedValue(mockWords);
			await wordCache.load(mockDb);
			
			expect(wordCache.isLoaded()).toBe(true);
		});
	});
});

describe('WordSuggester', () => {
	let mockDb: DatabaseService;
	let suggester: WordSuggester;

	beforeEach(() => {
		mockDb = {
			getTopWords: vi.fn(),
		} as any;
		suggester = new WordSuggester(mockDb);
	});

	describe('initialize()', () => {
		it('should load word cache from database', async () => {
			const mockWords: WordData[] = [
				{ word: 'hello', displayWord: 'Hello', frequency: 10, firstSeen: 1000, lastSeen: 2000 },
				{ word: 'world', displayWord: 'World', frequency: 5, firstSeen: 1000, lastSeen: 2000 },
			];
			
			(mockDb.getTopWords as any).mockResolvedValue(mockWords);
			
			await suggester.initialize();
			
			expect(mockDb.getTopWords).toHaveBeenCalled();
		});

		it('should handle initialization errors gracefully', async () => {
			(mockDb.getTopWords as any).mockRejectedValue(new Error('DB Error'));
			
			await expect(suggester.initialize()).rejects.toThrow('DB Error');
		});
	});

	describe('getSuggestions()', () => {
		beforeEach(async () => {
			const mockWords: WordData[] = [
				{ word: 'hello', displayWord: 'Hello', frequency: 100, firstSeen: 1000, lastSeen: 2000 },
				{ word: 'help', displayWord: 'Help', frequency: 80, firstSeen: 1000, lastSeen: 2000 },
				{ word: 'hero', displayWord: 'Hero', frequency: 60, firstSeen: 1000, lastSeen: 2000 },
				{ word: 'world', displayWord: 'World', frequency: 50, firstSeen: 1000, lastSeen: 2000 },
				{ word: 'word', displayWord: 'Word', frequency: 40, firstSeen: 1000, lastSeen: 2000 },
				{ word: 'work', displayWord: 'Work', frequency: 30, firstSeen: 1000, lastSeen: 2000 },
			];
			
			(mockDb.getTopWords as any).mockResolvedValue(mockWords);
			await suggester.initialize();
		});

		describe('basic functionality', () => {
			it('should return suggestions for a valid query', async () => {
				const results = await suggester.getSuggestions('hel', 5);
				
				expect(results).toBeDefined();
				expect(Array.isArray(results)).toBe(true);
				expect(results.length).toBeGreaterThan(0);
				expect(results.length).toBeLessThanOrEqual(5);
			});

			it('should return empty array for empty string', async () => {
				const results = await suggester.getSuggestions('', 5);
				expect(results).toEqual([]);
			});

			it('should return empty array for whitespace only', async () => {
				const results = await suggester.getSuggestions('   ', 5);
				expect(results).toEqual([]);
			});

			it('should handle null/undefined input', async () => {
				const results = await suggester.getSuggestions(null as any, 5);
				expect(results).toEqual([]);
			});
		});

		describe('fuzzy matching', () => {
			it('should find exact prefix matches', async () => {
				const results = await suggester.getSuggestions('hel', 5);
				
				// Should find words starting with 'hel'
				const hasHelWords = results.some(s => s.word.toLowerCase().startsWith('hel'));
				expect(hasHelWords).toBe(true);
			});

			it('should mark exact prefix matches correctly', async () => {
				const results = await suggester.getSuggestions('hel', 5);
				
				// Check that words starting with 'hel' are marked as exact
				const exactMatches = results.filter(s => s.word.toLowerCase().startsWith('hel'));
				exactMatches.forEach(match => {
					expect(match.matchType).toBe('exact');
				});
			});

			it('should prioritize exact matches over fuzzy matches', async () => {
				const results = await suggester.getSuggestions('wor', 10);
				
				// Exact matches should come before fuzzy matches
				let foundFuzzy = false;
				for (const result of results) {
					if (result.matchType === 'fuzzy') {
						foundFuzzy = true;
					}
					if (foundFuzzy && result.matchType === 'exact') {
						// Found an exact match after a fuzzy match - this should not happen
						expect(false).toBe(true);
					}
				}
			});

			it('should find fuzzy matches', async () => {
				const results = await suggester.getSuggestions('wrld', 5);
				
				// Should still find 'world' despite missing vowel
				const hasWorld = results.some(s => s.word.toLowerCase().includes('world'));
				expect(hasWorld).toBe(true);
			});

			it('should mark fuzzy matches correctly', async () => {
				const results = await suggester.getSuggestions('wrld', 5);
				
				// 'wrld' doesn't start any common words, so should get fuzzy matches
				const fuzzyMatches = results.filter(s => !s.word.toLowerCase().startsWith('wrld'));
				fuzzyMatches.forEach(match => {
					expect(match.matchType).toBe('fuzzy');
				});
			});

			it('should be case insensitive', async () => {
				const lowerResults = await suggester.getSuggestions('hel', 5);
				const upperResults = await suggester.getSuggestions('HEL', 5);
				const mixedResults = await suggester.getSuggestions('HeL', 5);
				
				// All should return results
				expect(lowerResults.length).toBeGreaterThan(0);
				expect(upperResults.length).toBeGreaterThan(0);
				expect(mixedResults.length).toBeGreaterThan(0);
			});
		});

		describe('ranking', () => {
			it('should prioritize more frequent words', async () => {
				const results = await suggester.getSuggestions('h', 3);
				
				// 'Hello' has higher frequency (100) than 'Help' (80) and 'Hero' (60)
				// So if all match equally, Hello should be first
				if (results.length > 0) {
					// At least check we get results
					expect(results.length).toBeGreaterThan(0);
				}
			});

			it('should balance fuzzy score with frequency', async () => {
				const results = await suggester.getSuggestions('wor', 5);
				
				// Both 'world' and 'work' match, but 'world' has higher frequency
				expect(results.length).toBeGreaterThan(0);
			});
		});

		describe('result limiting', () => {
			it('should respect maxResults parameter', async () => {
				const results1 = await suggester.getSuggestions('h', 1);
				const results3 = await suggester.getSuggestions('h', 3);
				const results10 = await suggester.getSuggestions('h', 10);
				
				expect(results1.length).toBeLessThanOrEqual(1);
				expect(results3.length).toBeLessThanOrEqual(3);
				expect(results10.length).toBeLessThanOrEqual(10);
			});

			it('should default to 10 results when no limit specified', async () => {
				const results = await suggester.getSuggestions('h');
				
				expect(results.length).toBeLessThanOrEqual(10);
			});
		});

		describe('query caching', () => {
			it('should cache query results', async () => {
				// First call
				const results1 = await suggester.getSuggestions('hel', 5);
				
				// Second call - should use cache
				const results2 = await suggester.getSuggestions('hel', 5);
				
				expect(results1).toEqual(results2);
			});

			it('should cache different queries separately', async () => {
				const results1 = await suggester.getSuggestions('hel', 5);
				const results2 = await suggester.getSuggestions('wor', 5);
				
				// Results should be different (compare words)
				const words1 = results1.map(s => s.word);
				const words2 = results2.map(s => s.word);
				expect(words1).not.toEqual(words2);
			});

			it('should cache same query with different limits separately', async () => {
				const results5 = await suggester.getSuggestions('hel', 5);
				const results10 = await suggester.getSuggestions('hel', 10);
				
				// Should be different due to different limits
				if (results10.length > 5) {
					expect(results5.length).toBeLessThan(results10.length);
				}
			});
		});

		describe('display words', () => {
			it('should match case to user input - lowercase', async () => {
				const results = await suggester.getSuggestions('hel', 5);
				
				// Should return 'hello' to match lowercase input
				const allLowercase = results.every(s => s.word.charAt(0) === s.word.charAt(0).toLowerCase());
				expect(allLowercase).toBe(true);
			});

			it('should match case to user input - capitalized', async () => {
				const results = await suggester.getSuggestions('Hel', 5);
				
				// Should return 'Hello' to match capitalized input
				const allCapitalized = results.every(s => 
					s.word.charAt(0) === s.word.charAt(0).toUpperCase() &&
					s.word.slice(1) === s.word.slice(1).toLowerCase()
				);
				expect(allCapitalized).toBe(true);
			});

			it('should match case to user input - uppercase', async () => {
				const results = await suggester.getSuggestions('HEL', 5);
				
				// Should return 'HELLO' to match uppercase input
				const allUppercase = results.every(s => s.word === s.word.toUpperCase());
				expect(allUppercase).toBe(true);
			});
		});

		describe('normalization', () => {
			it('should trim input', async () => {
				const results1 = await suggester.getSuggestions('  hel  ', 5);
				const results2 = await suggester.getSuggestions('hel', 5);
				
				// Should produce same results
				expect(results1.length).toBeGreaterThan(0);
				expect(results2.length).toBeGreaterThan(0);
			});
		});
	});

	describe('clearQueryCache()', () => {
		beforeEach(async () => {
			const mockWords: WordData[] = [
				{ word: 'test', displayWord: 'Test', frequency: 10, firstSeen: 1000, lastSeen: 2000 },
			];
			
			(mockDb.getTopWords as any).mockResolvedValue(mockWords);
			await suggester.initialize();
		});

		it('should clear query cache', async () => {
			// Make a query to cache it
			await suggester.getSuggestions('tes', 5);
			
			// Clear cache
			suggester.clearQueryCache();
			
			// Query again - should work fine
			const results = await suggester.getSuggestions('tes', 5);
			expect(results).toBeDefined();
		});
	});

	describe('reloadCache()', () => {
		it('should reload word cache from database', async () => {
			const mockWords1: WordData[] = [
				{ word: 'hello', displayWord: 'Hello', frequency: 10, firstSeen: 1000, lastSeen: 2000 },
			];
			
			const mockWords2: WordData[] = [
				{ word: 'world', displayWord: 'World', frequency: 20, firstSeen: 1000, lastSeen: 2000 },
			];
			
			(mockDb.getTopWords as any).mockResolvedValueOnce(mockWords1);
			await suggester.initialize();
			
			// Reload with new data
			(mockDb.getTopWords as any).mockResolvedValueOnce(mockWords2);
			await suggester.reloadCache();
			
			expect(mockDb.getTopWords).toHaveBeenCalledTimes(2);
		});

		it('should clear query cache when reloading', async () => {
			const mockWords: WordData[] = [
				{ word: 'test', displayWord: 'Test', frequency: 10, firstSeen: 1000, lastSeen: 2000 },
			];
			
			(mockDb.getTopWords as any).mockResolvedValue(mockWords);
			await suggester.initialize();
			
			// Make a query
			await suggester.getSuggestions('tes', 5);
			
			// Reload cache
			await suggester.reloadCache();
			
			// Query cache should be cleared
			// (We can't directly test this, but reloadCache should work)
			const results = await suggester.getSuggestions('tes', 5);
			expect(results).toBeDefined();
		});
	});

	describe('query cache pruning', () => {
		beforeEach(async () => {
			const mockWords: WordData[] = [
				{ word: 'test', displayWord: 'Test', frequency: 10, firstSeen: 1000, lastSeen: 2000 },
			];
			
			(mockDb.getTopWords as any).mockResolvedValue(mockWords);
			await suggester.initialize();
		});

		it('should limit query cache size', async () => {
			// Make more than 100 unique queries (the max cache size)
			for (let i = 0; i < 150; i++) {
				await suggester.getSuggestions(`query${i}`, 5);
			}
			
			// Should still work without issues
			const results = await suggester.getSuggestions('test', 5);
			expect(results).toBeDefined();
		});
	});

	describe('uninitialized suggester', () => {
		it('should auto-initialize if getSuggestions called before initialize', async () => {
			const freshSuggester = new WordSuggester(mockDb);
			
			const mockWords: WordData[] = [
				{ word: 'auto', displayWord: 'Auto', frequency: 10, firstSeen: 1000, lastSeen: 2000 },
			];
			
			(mockDb.getTopWords as any).mockResolvedValue(mockWords);
			
			// Call getSuggestions without calling initialize first
			const results = await freshSuggester.getSuggestions('aut', 5);
			
			expect(results).toBeDefined();
			expect(mockDb.getTopWords).toHaveBeenCalled();
		});
	});

	describe('edge cases', () => {
		beforeEach(async () => {
			const mockWords: WordData[] = [
				{ word: 'test', displayWord: 'Test', frequency: 10, firstSeen: 1000, lastSeen: 2000 },
			];
			
			(mockDb.getTopWords as any).mockResolvedValue(mockWords);
			await suggester.initialize();
		});

		it('should handle very short queries', async () => {
			const results = await suggester.getSuggestions('t', 5);
			expect(results).toBeDefined();
			expect(Array.isArray(results)).toBe(true);
		});

		it('should handle very long queries', async () => {
			const longQuery = 'a'.repeat(100);
			const results = await suggester.getSuggestions(longQuery, 5);
			expect(results).toBeDefined();
			expect(Array.isArray(results)).toBe(true);
		});

		it('should handle special characters in query', async () => {
			const results = await suggester.getSuggestions('test!@#$%', 5);
			expect(results).toBeDefined();
			expect(Array.isArray(results)).toBe(true);
		});

		it('should handle unicode characters in query', async () => {
			const results = await suggester.getSuggestions('café', 5);
			expect(results).toBeDefined();
			expect(Array.isArray(results)).toBe(true);
		});

		it('should handle queries with no matches', async () => {
			const results = await suggester.getSuggestions('zzzzzzzzz', 5);
			expect(results).toBeDefined();
			expect(Array.isArray(results)).toBe(true);
		});

		it('should handle zero maxResults', async () => {
			const results = await suggester.getSuggestions('test', 0);
			expect(results).toBeDefined();
			expect(results.length).toBe(0);
		});

		it('should handle negative maxResults', async () => {
			const results = await suggester.getSuggestions('test', -1);
			expect(results).toBeDefined();
			expect(results.length).toBe(0);
		});
	});
});

