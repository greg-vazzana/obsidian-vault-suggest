import { describe, it, expect, beforeEach, vi } from 'vitest';
import { WordCompletionSuggest } from '../../src/editor/WordCompletionSuggest';
import { WordSuggester, Suggestion } from '../../src/suggester/WordSuggester';
import { ContextDetector } from '../../src/context/ContextDetector';
import { Editor, TFile, EditorPosition } from 'obsidian';
import AutocompletePlugin from '../../main';

describe('WordCompletionSuggest', () => {
	let suggest: WordCompletionSuggest;
	let mockPlugin: any;
	let mockSuggester: any;
	let mockContextDetector: any;
	let mockEditor: any;
	let mockFile: TFile;

	beforeEach(() => {
		// Create mock suggester
		mockSuggester = {
			getSuggestions: vi.fn().mockResolvedValue([]),
		} as any;

		// Create mock context detector (defaults to not blocking)
		mockContextDetector = {
			shouldDisableAutocomplete: vi.fn().mockReturnValue(false),
			setEnabled: vi.fn(),
		} as any;

		// Create mock plugin
		mockPlugin = {
			app: {
				vault: {},
			},
			settings: {
				enabled: true,
				minTriggerLength: 2,
				maxSuggestions: 10,
				caseSensitive: false,
			},
			isReady: vi.fn().mockReturnValue(true),
		} as any;

		// Create word completion suggest
		suggest = new WordCompletionSuggest(mockPlugin, mockSuggester, mockContextDetector);

		// Create mock editor
		mockEditor = {
			lines: ['This is a test line'],
			getLine: vi.fn((line: number) => mockEditor.lines[line] || ''),
			setLine: vi.fn((line: number, text: string) => {
				mockEditor.lines[line] = text;
			}),
			getCursor: vi.fn(() => ({ line: 0, ch: 0 })),
			setCursor: vi.fn(),
			replaceRange: vi.fn((replacement: string, from: { line: number; ch: number }, to?: { line: number; ch: number }) => {
				if (!to) to = from;
				const line = mockEditor.lines[from.line];
				const before = line.substring(0, from.ch);
				const after = line.substring(to.ch);
				mockEditor.lines[from.line] = before + replacement + after;
			}),
		};
		
		// Create mock file
		mockFile = new TFile();
	});

	describe('onTrigger()', () => {
		it('should return null if plugin is not ready', () => {
			mockPlugin.isReady.mockReturnValue(false);

			const cursor: EditorPosition = { line: 0, ch: 7 };
			const result = suggest.onTrigger(cursor, mockEditor, mockFile);

			expect(result).toBeNull();
		});

		it('should return null if cursor is not in a word', () => {
			mockEditor.lines[0] = '   ';
			const cursor: EditorPosition = { line: 0, ch: 1 };
			
			const result = suggest.onTrigger(cursor, mockEditor, mockFile);

			expect(result).toBeNull();
		});

		it('should return null if word is too short', () => {
			mockEditor.lines[0] = 'a';
			const cursor: EditorPosition = { line: 0, ch: 1 };
			
			const result = suggest.onTrigger(cursor, mockEditor, mockFile);

			expect(result).toBeNull();
		});

		it('should trigger when typing a word with minimum length', () => {
			mockEditor.lines[0] = 'test';
			const cursor: EditorPosition = { line: 0, ch: 4 };
			
			const result = suggest.onTrigger(cursor, mockEditor, mockFile);

			expect(result).not.toBeNull();
			expect(result?.query).toBe('test');
			expect(result?.start).toEqual({ line: 0, ch: 0 });
			expect(result?.end).toEqual({ line: 0, ch: 4 });
		});

		it('should trigger when cursor is in middle of word', () => {
			mockEditor.lines[0] = 'testing';
			const cursor: EditorPosition = { line: 0, ch: 4 };
			
			const result = suggest.onTrigger(cursor, mockEditor, mockFile);

			expect(result).not.toBeNull();
			expect(result?.query).toBe('testing');
		});

		it('should extract word after spaces', () => {
			mockEditor.lines[0] = 'hello world';
			const cursor: EditorPosition = { line: 0, ch: 11 };
			
			const result = suggest.onTrigger(cursor, mockEditor, mockFile);

			expect(result).not.toBeNull();
			expect(result?.query).toBe('world');
			expect(result?.start).toEqual({ line: 0, ch: 6 });
			expect(result?.end).toEqual({ line: 0, ch: 11 });
		});

		it('should handle contractions with apostrophes', () => {
			mockEditor.lines[0] = "don't";
			const cursor: EditorPosition = { line: 0, ch: 5 };
			
			const result = suggest.onTrigger(cursor, mockEditor, mockFile);

			expect(result).not.toBeNull();
			expect(result?.query).toBe("don't");
		});

		it('should handle hyphenated words', () => {
			mockEditor.lines[0] = 'well-known';
			const cursor: EditorPosition = { line: 0, ch: 10 };
			
			const result = suggest.onTrigger(cursor, mockEditor, mockFile);

			expect(result).not.toBeNull();
			expect(result?.query).toBe('well-known');
		});

		it('should handle unicode characters', () => {
			mockEditor.lines[0] = 'café';
			const cursor: EditorPosition = { line: 0, ch: 4 };
			
			const result = suggest.onTrigger(cursor, mockEditor, mockFile);

			expect(result).not.toBeNull();
			expect(result?.query).toBe('café');
		});

		it('should stop at punctuation', () => {
			mockEditor.lines[0] = 'hello,world';
			const cursor: EditorPosition = { line: 0, ch: 11 };
			
			const result = suggest.onTrigger(cursor, mockEditor, mockFile);

			expect(result).not.toBeNull();
			expect(result?.query).toBe('world');
			expect(result?.start.ch).toBe(6);
		});

		it('should stop at parentheses', () => {
			mockEditor.lines[0] = '(test)';
			const cursor: EditorPosition = { line: 0, ch: 5 };
			
			const result = suggest.onTrigger(cursor, mockEditor, mockFile);

			expect(result).not.toBeNull();
			expect(result?.query).toBe('test');
		});

		it('should handle word at start of line', () => {
			mockEditor.lines[0] = 'test';
			const cursor: EditorPosition = { line: 0, ch: 4 };
			
			const result = suggest.onTrigger(cursor, mockEditor, mockFile);

			expect(result).not.toBeNull();
			expect(result?.start.ch).toBe(0);
		});

		it('should handle word at end of line', () => {
			mockEditor.lines[0] = 'hello world';
			const cursor: EditorPosition = { line: 0, ch: 11 };
			
			const result = suggest.onTrigger(cursor, mockEditor, mockFile);

			expect(result).not.toBeNull();
			expect(result?.end.ch).toBe(11);
		});
	});

	describe('getSuggestions()', () => {
		it('should return empty array for empty query', async () => {
			const context = {
				query: '',
				editor: mockEditor,
				file: mockFile,
				start: { line: 0, ch: 0 },
				end: { line: 0, ch: 0 },
			};

			const suggestions = await suggest.getSuggestions(context);

			expect(suggestions).toEqual([]);
			expect(mockSuggester.getSuggestions).not.toHaveBeenCalled();
		});

		it('should return empty array for query below minimum length', async () => {
			const context = {
				query: 'a',
				editor: mockEditor,
				file: mockFile,
				start: { line: 0, ch: 0 },
				end: { line: 0, ch: 1 },
			};

			const suggestions = await suggest.getSuggestions(context);

			expect(suggestions).toEqual([]);
			expect(mockSuggester.getSuggestions).not.toHaveBeenCalled();
		});

		it('should call word suggester with query and max suggestions', async () => {
			const mockSuggestions: Suggestion[] = [
				{ word: 'testing', matchType: 'exact', score: 100 },
				{ word: 'tester', matchType: 'exact', score: 90 },
				{ word: 'test', matchType: 'exact', score: 80 }
			];
			mockSuggester.getSuggestions.mockResolvedValue(mockSuggestions);

			const context = {
				query: 'tes',
				editor: mockEditor,
				file: mockFile,
				start: { line: 0, ch: 0 },
				end: { line: 0, ch: 3 },
			};

			const suggestions = await suggest.getSuggestions(context);

			expect(mockSuggester.getSuggestions).toHaveBeenCalledWith('tes', 10);
			expect(suggestions).toEqual(mockSuggestions);
		});

		it('should filter out exact query match (case-insensitive)', async () => {
			const mockSuggestions: Suggestion[] = [
				{ word: 'test', matchType: 'exact', score: 100 },
				{ word: 'testing', matchType: 'exact', score: 90 },
				{ word: 'tester', matchType: 'exact', score: 80 }
			];
			mockSuggester.getSuggestions.mockResolvedValue(mockSuggestions);

			const context = {
				query: 'test',
				editor: mockEditor,
				file: mockFile,
				start: { line: 0, ch: 0 },
				end: { line: 0, ch: 4 },
			};

			const suggestions = await suggest.getSuggestions(context);

			expect(suggestions).toHaveLength(2);
			expect(suggestions.map(s => s.word)).toEqual(['testing', 'tester']);
		});

		it('should filter out exact match with different case', async () => {
			const mockSuggestions: Suggestion[] = [
				{ word: 'Test', matchType: 'exact', score: 100 },
				{ word: 'testing', matchType: 'exact', score: 90 },
				{ word: 'tester', matchType: 'exact', score: 80 }
			];
			mockSuggester.getSuggestions.mockResolvedValue(mockSuggestions);

			const context = {
				query: 'test',
				editor: mockEditor,
				file: mockFile,
				start: { line: 0, ch: 0 },
				end: { line: 0, ch: 4 },
			};

			const suggestions = await suggest.getSuggestions(context);

			expect(suggestions).toHaveLength(2);
			expect(suggestions.map(s => s.word)).toEqual(['testing', 'tester']);
		});

		it('should handle errors gracefully', async () => {
			mockSuggester.getSuggestions.mockRejectedValue(new Error('Database error'));

			const context = {
				query: 'test',
				editor: mockEditor,
				file: mockFile,
				start: { line: 0, ch: 0 },
				end: { line: 0, ch: 4 },
			};

			const suggestions = await suggest.getSuggestions(context);

			expect(suggestions).toEqual([]);
		});

		it('should use maxSuggestions from plugin settings', async () => {
			mockPlugin.settings.maxSuggestions = 5;
			const mockSuggestions: Suggestion[] = [
				{ word: 'a', matchType: 'exact', score: 100 },
				{ word: 'b', matchType: 'exact', score: 90 },
				{ word: 'c', matchType: 'exact', score: 80 }
			];
			mockSuggester.getSuggestions.mockResolvedValue(mockSuggestions);

			const context = {
				query: 'te',
				editor: mockEditor,
				file: mockFile,
				start: { line: 0, ch: 0 },
				end: { line: 0, ch: 2 },
			};

			await suggest.getSuggestions(context);

			expect(mockSuggester.getSuggestions).toHaveBeenCalledWith('te', 5);
		});
	});

	describe('selectSuggestion()', () => {
		beforeEach(() => {
			// Set up context that would be set by EditorSuggest
			suggest.context = {
				query: 'tes',
				editor: mockEditor,
				file: mockFile,
				start: { line: 0, ch: 0 },
				end: { line: 0, ch: 3 },
			};
		});

		it('should replace partial word with suggestion', () => {
			mockEditor.lines[0] = 'tes';
			
			const suggestion: Suggestion = { word: 'testing', matchType: 'exact', score: 100 };
			suggest.selectSuggestion(suggestion, {} as KeyboardEvent);

			expect(mockEditor.lines[0]).toBe('testing');
		});

		it('should position cursor after inserted word', () => {
			mockEditor.lines[0] = 'tes';
			
			const suggestion: Suggestion = { word: 'testing', matchType: 'exact', score: 100 };
			suggest.selectSuggestion(suggestion, {} as KeyboardEvent);

			expect(mockEditor.setCursor).toHaveBeenCalledWith({ line: 0, ch: 7 });
		});

		it('should replace word in middle of sentence', () => {
			mockEditor.lines[0] = 'This is tes line';
			suggest.context = {
				query: 'tes',
				editor: mockEditor,
				file: mockFile,
				start: { line: 0, ch: 8 },
				end: { line: 0, ch: 11 },
			};
			
			const suggestion: Suggestion = { word: 'test', matchType: 'exact', score: 100 };
			suggest.selectSuggestion(suggestion, {} as KeyboardEvent);

			expect(mockEditor.lines[0]).toBe('This is test line');
		});

		it('should handle longer replacement', () => {
			mockEditor.lines[0] = 'te';
			suggest.context = {
				query: 'te',
				editor: mockEditor,
				file: mockFile,
				start: { line: 0, ch: 0 },
				end: { line: 0, ch: 2 },
			};
			
			const suggestion: Suggestion = { word: 'testing', matchType: 'exact', score: 100 };
			suggest.selectSuggestion(suggestion, {} as KeyboardEvent);

			expect(mockEditor.lines[0]).toBe('testing');
			expect(mockEditor.setCursor).toHaveBeenCalledWith({ line: 0, ch: 7 });
		});

		it('should handle shorter replacement', () => {
			mockEditor.lines[0] = 'testing';
			suggest.context = {
				query: 'testing',
				editor: mockEditor,
				file: mockFile,
				start: { line: 0, ch: 0 },
				end: { line: 0, ch: 7 },
			};
			
			const suggestion: Suggestion = { word: 'test', matchType: 'exact', score: 100 };
			suggest.selectSuggestion(suggestion, {} as KeyboardEvent);

			expect(mockEditor.lines[0]).toBe('test');
			expect(mockEditor.setCursor).toHaveBeenCalledWith({ line: 0, ch: 4 });
		});

		it('should do nothing if context is not set', () => {
			suggest.context = null;
			mockEditor.lines[0] = 'test';
			
			const suggestion: Suggestion = { word: 'testing', matchType: 'exact', score: 100 };
			suggest.selectSuggestion(suggestion, {} as KeyboardEvent);

			// Line should remain unchanged
			expect(mockEditor.lines[0]).toBe('test');
		});

		it('should preserve text before and after word', () => {
			mockEditor.lines[0] = 'prefix tes suffix';
			suggest.context = {
				query: 'tes',
				editor: mockEditor,
				file: mockFile,
				start: { line: 0, ch: 7 },
				end: { line: 0, ch: 10 },
			};
			
			const suggestion: Suggestion = { word: 'testing', matchType: 'exact', score: 100 };
			suggest.selectSuggestion(suggestion, {} as KeyboardEvent);

			expect(mockEditor.lines[0]).toBe('prefix testing suffix');
		});
	});

	describe('renderSuggestion()', () => {
		it('should render exact match suggestion', () => {
			// Mock HTMLElement
			const el = {
				empty: vi.fn(),
				addClass: vi.fn(),
				createSpan: vi.fn(function(this: any, opts?: any) {
					return {
						setText: vi.fn(),
						...opts
					};
				}),
			} as any;
			
			const suggestion: Suggestion = { word: 'testing', matchType: 'exact', score: 100 };
			suggest.renderSuggestion(suggestion, el);

			expect(el.empty).toHaveBeenCalled();
			expect(el.addClass).toHaveBeenCalledWith('autocomplete-suggestion');
			expect(el.createSpan).toHaveBeenCalledWith({ cls: 'autocomplete-word' });
		});

		it('should render fuzzy match with lightning icon', () => {
			// Mock HTMLElement
			const iconSpan = { setText: vi.fn() };
			const textSpan = { setText: vi.fn() };
			const el = {
				empty: vi.fn(),
				addClass: vi.fn(),
				createSpan: vi.fn()
					.mockReturnValueOnce(iconSpan)  // First call for icon
					.mockReturnValueOnce(textSpan), // Second call for text
			} as any;
			
			const suggestion: Suggestion = { word: 'testing', matchType: 'fuzzy', score: 50 };
			suggest.renderSuggestion(suggestion, el);

			expect(el.empty).toHaveBeenCalled();
			expect(el.addClass).toHaveBeenCalledWith('autocomplete-suggestion');
			expect(el.createSpan).toHaveBeenCalledWith({ cls: 'autocomplete-fuzzy-icon' });
			expect(iconSpan.setText).toHaveBeenCalledWith('⚡');
			expect(el.createSpan).toHaveBeenCalledWith({ cls: 'autocomplete-word' });
			expect(textSpan.setText).toHaveBeenCalledWith('testing');
		});

		it('should render different suggestions with different match types', () => {
			// Mock HTMLElements
			const el1 = {
				empty: vi.fn(),
				addClass: vi.fn(),
				createSpan: vi.fn().mockReturnValue({ setText: vi.fn() }),
			} as any;
			const el2 = {
				empty: vi.fn(),
				addClass: vi.fn(),
				createSpan: vi.fn().mockReturnValue({ setText: vi.fn() }),
			} as any;
			
			const exactSuggestion: Suggestion = { word: 'hello', matchType: 'exact', score: 100 };
			const fuzzySuggestion: Suggestion = { word: 'world', matchType: 'fuzzy', score: 50 };
			
			suggest.renderSuggestion(exactSuggestion, el1);
			suggest.renderSuggestion(fuzzySuggestion, el2);

			// Exact match should create 1 span (word only, no icon)
			expect(el1.createSpan).toHaveBeenCalledTimes(1);
			
			// Fuzzy match should create 2 spans (icon + word)
			expect(el2.createSpan).toHaveBeenCalledTimes(2);
		});
	});

	describe('setMinTriggerLength()', () => {
		it('should update minimum trigger length', () => {
			suggest.setMinTriggerLength(3);

			mockEditor.lines[0] = 'te';
			const cursor: EditorPosition = { line: 0, ch: 2 };
			
			const result = suggest.onTrigger(cursor, mockEditor, mockFile);

			expect(result).toBeNull();
		});

		it('should trigger with new minimum length', () => {
			suggest.setMinTriggerLength(3);

			mockEditor.lines[0] = 'tes';
			const cursor: EditorPosition = { line: 0, ch: 3 };
			
			const result = suggest.onTrigger(cursor, mockEditor, mockFile);

			expect(result).not.toBeNull();
		});

		it('should allow minimum length of 1', () => {
			suggest.setMinTriggerLength(1);

			mockEditor.lines[0] = 'a';
			const cursor: EditorPosition = { line: 0, ch: 1 };
			
			const result = suggest.onTrigger(cursor, mockEditor, mockFile);

			expect(result).not.toBeNull();
			expect(result?.query).toBe('a');
		});
	});

	describe('Word boundary detection', () => {
		it('should detect word boundaries with multiple spaces', () => {
			mockEditor.lines[0] = 'hello    world';
			const cursor: EditorPosition = { line: 0, ch: 14 };
			
			const result = suggest.onTrigger(cursor, mockEditor, mockFile);

			expect(result).not.toBeNull();
			expect(result?.query).toBe('world');
		});

		it('should detect word boundaries with tabs', () => {
			mockEditor.lines[0] = 'hello\tworld';
			const cursor: EditorPosition = { line: 0, ch: 11 };
			
			const result = suggest.onTrigger(cursor, mockEditor, mockFile);

			expect(result).not.toBeNull();
			expect(result?.query).toBe('world');
		});

		it('should detect word boundaries with brackets', () => {
			mockEditor.lines[0] = '[test]';
			const cursor: EditorPosition = { line: 0, ch: 5 };
			
			const result = suggest.onTrigger(cursor, mockEditor, mockFile);

			expect(result).not.toBeNull();
			expect(result?.query).toBe('test');
		});

		it('should detect word boundaries with quotes', () => {
			mockEditor.lines[0] = '"test"';
			const cursor: EditorPosition = { line: 0, ch: 5 };
			
			const result = suggest.onTrigger(cursor, mockEditor, mockFile);

			expect(result).not.toBeNull();
			expect(result?.query).toBe('test');
		});

		it('should handle markdown bold syntax', () => {
			mockEditor.lines[0] = '**test**';
			const cursor: EditorPosition = { line: 0, ch: 6 };
			
			const result = suggest.onTrigger(cursor, mockEditor, mockFile);

			expect(result).not.toBeNull();
			expect(result?.query).toBe('test');
		});

		it('should handle numbers in words', () => {
			mockEditor.lines[0] = 'test123';
			const cursor: EditorPosition = { line: 0, ch: 7 };
			
			const result = suggest.onTrigger(cursor, mockEditor, mockFile);

			expect(result).not.toBeNull();
			expect(result?.query).toBe('test123');
		});

		it('should handle words starting with numbers', () => {
			mockEditor.lines[0] = '123test';
			const cursor: EditorPosition = { line: 0, ch: 7 };
			
			const result = suggest.onTrigger(cursor, mockEditor, mockFile);

			expect(result).not.toBeNull();
			expect(result?.query).toBe('123test');
		});
	});

	describe('Integration scenarios', () => {
		it('should handle complete typing flow', async () => {
			// User types "tes"
			mockEditor.lines[0] = 'tes';
			const cursor: EditorPosition = { line: 0, ch: 3 };
			
			// Trigger should activate
			const triggerInfo = suggest.onTrigger(cursor, mockEditor, mockFile);
			expect(triggerInfo).not.toBeNull();
			expect(triggerInfo?.query).toBe('tes');

			// Get suggestions
			const mockSuggestions: Suggestion[] = [
				{ word: 'test', matchType: 'exact', score: 100 },
				{ word: 'testing', matchType: 'exact', score: 90 },
				{ word: 'tester', matchType: 'exact', score: 80 }
			];
			mockSuggester.getSuggestions.mockResolvedValue(mockSuggestions);
			suggest.context = {
				query: 'tes',
				editor: mockEditor,
				file: mockFile,
				start: triggerInfo!.start,
				end: triggerInfo!.end,
			};
			
			const suggestions = await suggest.getSuggestions(suggest.context);
			expect(suggestions).toHaveLength(3);

			// Select suggestion
			suggest.selectSuggestion(mockSuggestions[1], {} as KeyboardEvent);
			expect(mockEditor.lines[0]).toBe('testing');
		});

		it('should handle typing in markdown context', async () => {
			mockEditor.lines[0] = '# This is a tes';
			const cursor: EditorPosition = { line: 0, ch: 15 };
			
			const triggerInfo = suggest.onTrigger(cursor, mockEditor, mockFile);
			expect(triggerInfo?.query).toBe('tes');
			
			const mockSuggestions: Suggestion[] = [
				{ word: 'test', matchType: 'exact', score: 100 },
				{ word: 'testing', matchType: 'exact', score: 90 }
			];
			mockSuggester.getSuggestions.mockResolvedValue(mockSuggestions);
			suggest.context = {
				query: 'tes',
				editor: mockEditor,
				file: mockFile,
				start: triggerInfo!.start,
				end: triggerInfo!.end,
			};
			
			const suggestions = await suggest.getSuggestions(suggest.context);
			expect(suggestions.some(s => s.word === 'test')).toBe(true);
			
			suggest.selectSuggestion(mockSuggestions[0], {} as KeyboardEvent);
			expect(mockEditor.lines[0]).toBe('# This is a test');
		});

		it('should handle typing in list context', async () => {
			mockEditor.lines[0] = '- Item with tes';
			const cursor: EditorPosition = { line: 0, ch: 15 };
			
			const triggerInfo = suggest.onTrigger(cursor, mockEditor, mockFile);
			expect(triggerInfo?.query).toBe('tes');
		});
	});
});

