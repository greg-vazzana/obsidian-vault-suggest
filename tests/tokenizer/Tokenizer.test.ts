import { describe, it, expect, beforeEach } from 'vitest';
import { Tokenizer } from '../../src/tokenizer/Tokenizer';

describe('Tokenizer', () => {
	let tokenizer: Tokenizer;

	beforeEach(() => {
		tokenizer = new Tokenizer(2);
	});

	describe('tokenize()', () => {
		describe('contractions', () => {
			it('should keep contractions as single words', () => {
				const result = tokenizer.tokenize("don't, isn't, won't, can't");
				expect(result.words).toContain("don't");
				expect(result.words).toContain("isn't");
				expect(result.words).toContain("won't");
				expect(result.words).toContain("can't");
			});

		it('should handle possessives', () => {
			const result = tokenizer.tokenize("users' items and user's item");
			expect(result.words).toContain("users'");
			expect(result.words).toContain("items");
			expect(result.words).toContain("user's");
			expect(result.words).toContain("item");
		});
		});

		describe('hyphens', () => {
			it('should keep hyphenated words together', () => {
				const result = tokenizer.tokenize('non-urgent end-of-line state-of-the-art');
				expect(result.words).toContain('non-urgent');
				expect(result.words).toContain('end-of-line');
				expect(result.words).toContain('state-of-the-art');
			});

			it('should handle mixed alphanumeric with hyphens', () => {
				const result = tokenizer.tokenize('COVID-19 3D-printing');
				expect(result.words).toContain('COVID-19');
				expect(result.words).toContain('3D-printing');
			});
		});

		describe('number ranges', () => {
			it('should split number ranges into separate numbers', () => {
				const result = tokenizer.tokenize('years 2020-2023 and 1990-2000');
				// Pure numbers are rejected (no letters), so they won't appear
				expect(result.words).toContain('years');
				expect(result.words).toContain('and');
				expect(result.words).not.toContain('2020');
				expect(result.words).not.toContain('2023');
			});

			it('should not split alphanumeric ranges', () => {
				const result = tokenizer.tokenize('version 1.0-2.0 and COVID-19');
				expect(result.words).toContain('COVID-19');
			});
		});

		describe('unicode support', () => {
			it('should handle accented characters', () => {
				const result = tokenizer.tokenize('café naïve résumé');
				expect(result.words).toContain('café');
				expect(result.words).toContain('naïve');
				expect(result.words).toContain('résumé');
			});

			it('should handle non-Latin scripts', () => {
				const result = tokenizer.tokenize('hello мир 你好 مرحبا');
				expect(result.words).toContain('hello');
				expect(result.words).toContain('мир');
				expect(result.words).toContain('你好');
				expect(result.words).toContain('مرحبا');
			});

			it('should handle emoji-adjacent words', () => {
				const result = tokenizer.tokenize('test 🎉 hello 👍 world');
				expect(result.words).toContain('test');
				expect(result.words).toContain('hello');
				expect(result.words).toContain('world');
			});
		});

		describe('word validation', () => {
			it('should respect minimum length', () => {
				const result = tokenizer.tokenize('a ab abc abcd');
				expect(result.words).not.toContain('a');
				expect(result.words).toContain('ab');
				expect(result.words).toContain('abc');
				expect(result.words).toContain('abcd');
			});

			it('should reject pure numbers', () => {
				const result = tokenizer.tokenize('test 123 456 hello 789');
				expect(result.words).toContain('test');
				expect(result.words).toContain('hello');
				expect(result.words).not.toContain('123');
				expect(result.words).not.toContain('456');
				expect(result.words).not.toContain('789');
			});

			it('should accept alphanumeric words', () => {
				const result = tokenizer.tokenize('user123 test456 abc789def');
				expect(result.words).toContain('user123');
				expect(result.words).toContain('test456');
				expect(result.words).toContain('abc789def');
			});

			it('should accept single letters with numbers', () => {
				const result = tokenizer.tokenize('2D 3D A1 B2');
				expect(result.words).toContain('2D');
				expect(result.words).toContain('3D');
				expect(result.words).toContain('A1');
				expect(result.words).toContain('B2');
			});
		});

		describe('frequency counting', () => {
			it('should count word frequencies correctly', () => {
				const result = tokenizer.tokenize('test test hello world hello test');
				expect(result.wordFrequency.get('test')).toBe(3);
				expect(result.wordFrequency.get('hello')).toBe(2);
				expect(result.wordFrequency.get('world')).toBe(1);
			});

			it('should return correct word count', () => {
				const result = tokenizer.tokenize('test test hello world');
				expect(result.words.length).toBe(4);
				expect(result.wordFrequency.size).toBe(3);
			});

			it('should handle case sensitivity in counting', () => {
				const result = tokenizer.tokenize('Test test TEST hello Hello');
				// Words are not normalized in tokenize(), so each case is separate
				expect(result.wordFrequency.get('Test')).toBe(1);
				expect(result.wordFrequency.get('test')).toBe(1);
				expect(result.wordFrequency.get('TEST')).toBe(1);
			});
		});

		describe('edge cases', () => {
			it('should handle empty string', () => {
				const result = tokenizer.tokenize('');
				expect(result.words).toHaveLength(0);
				expect(result.wordFrequency.size).toBe(0);
			});

			it('should handle whitespace only', () => {
				const result = tokenizer.tokenize('   \n\t\r\n   ');
				expect(result.words).toHaveLength(0);
			});

			it('should handle punctuation only', () => {
				const result = tokenizer.tokenize('!@#$%^&*()_+{}[]|:";\'<>?,./');
				expect(result.words).toHaveLength(0);
			});

			it('should handle mixed punctuation and words', () => {
				const result = tokenizer.tokenize('Hello, world! How are you?');
				expect(result.words).toContain('Hello');
				expect(result.words).toContain('world');
				expect(result.words).toContain('How');
				expect(result.words).toContain('are');
				expect(result.words).toContain('you');
			});

			it('should not crash on very long words', () => {
				const longWord = 'a'.repeat(1000);
				const result = tokenizer.tokenize(longWord);
				expect(result.words).toContain(longWord);
			});
		});
	});

	describe('tokenizeMarkdown()', () => {
		describe('frontmatter', () => {
			it('should remove YAML frontmatter', () => {
				const markdown = `---
title: Test
tags: [test, markdown]
---

Content here`;
				const result = tokenizer.tokenizeMarkdown(markdown);
				expect(result.words).not.toContain('title');
				expect(result.words).not.toContain('tags');
				expect(result.words).toContain('Content');
			});
		});

		describe('code blocks', () => {
			it('should remove fenced code blocks', () => {
				const markdown = `Before

\`\`\`javascript
const code = "should not appear";
\`\`\`

After`;
				const result = tokenizer.tokenizeMarkdown(markdown);
				expect(result.words).toContain('Before');
				expect(result.words).toContain('After');
				expect(result.words).not.toContain('const');
				expect(result.words).not.toContain('code');
			});

			it('should remove inline code', () => {
				const markdown = 'Use `console.log()` for debugging';
				const result = tokenizer.tokenizeMarkdown(markdown);
				expect(result.words).toContain('Use');
				expect(result.words).toContain('for');
				expect(result.words).toContain('debugging');
				expect(result.words).not.toContain('console');
			});
		});

		describe('links', () => {
			it('should extract text from wikilinks', () => {
				const markdown = '[[My Document]] and [[link|Display Text]]';
				const result = tokenizer.tokenizeMarkdown(markdown);
				expect(result.words).toContain('My');
				expect(result.words).toContain('Document');
				expect(result.words).toContain('Display');
				expect(result.words).toContain('Text');
			});

			it('should extract text from markdown links', () => {
				const markdown = '[Click here](https://example.com)';
				const result = tokenizer.tokenizeMarkdown(markdown);
				expect(result.words).toContain('Click');
				expect(result.words).toContain('here');
				expect(result.words).not.toContain('https');
			});

			it('should remove images', () => {
				const markdown = '![Alt text](image.png)';
				const result = tokenizer.tokenizeMarkdown(markdown);
				expect(result.words).toHaveLength(0);
			});
		});

		describe('formatting', () => {
			it('should strip bold and italic', () => {
				const markdown = '**bold** and *italic* and __bold__ and _italic_';
				const result = tokenizer.tokenizeMarkdown(markdown);
				expect(result.words).toContain('bold');
				expect(result.words).toContain('italic');
				expect(result.words).toContain('and');
			});

			it('should strip strikethrough', () => {
				const markdown = '~~strikethrough text~~';
				const result = tokenizer.tokenizeMarkdown(markdown);
				expect(result.words).toContain('strikethrough');
				expect(result.words).toContain('text');
			});

			it('should strip highlights', () => {
				const markdown = '==highlighted text==';
				const result = tokenizer.tokenizeMarkdown(markdown);
				expect(result.words).toContain('highlighted');
				expect(result.words).toContain('text');
			});
		});

		describe('headers and structure', () => {
			it('should remove header markers', () => {
				const markdown = `# H1
## H2
### H3`;
				const result = tokenizer.tokenizeMarkdown(markdown);
				expect(result.words).toContain('H1');
				expect(result.words).toContain('H2');
				expect(result.words).toContain('H3');
			});

			it('should remove blockquote markers', () => {
				const markdown = '> This is a quote';
				const result = tokenizer.tokenizeMarkdown(markdown);
				expect(result.words).toContain('This');
				expect(result.words).toContain('quote');
			});

			it('should remove horizontal rules', () => {
				const markdown = `Before
---
After`;
				const result = tokenizer.tokenizeMarkdown(markdown);
				expect(result.words).toContain('Before');
				expect(result.words).toContain('After');
			});
		});

		describe('lists', () => {
			it('should remove list markers', () => {
				const markdown = `- Item one
* Item two
+ Item three
1. Item four`;
				const result = tokenizer.tokenizeMarkdown(markdown);
				expect(result.words).toContain('Item');
				expect(result.words).toContain('one');
				expect(result.words).toContain('two');
				expect(result.words).toContain('three');
				expect(result.words).toContain('four');
			});

			it('should remove task list markers', () => {
				const markdown = `- [ ] Unchecked task
- [x] Checked task
- [X] Also checked`;
				const result = tokenizer.tokenizeMarkdown(markdown);
				expect(result.words).toContain('Unchecked');
				expect(result.words).toContain('task');
				expect(result.words).toContain('Checked');
				expect(result.words).toContain('Also');
			});
		});

		describe('HTML', () => {
			it('should remove HTML tags', () => {
				const markdown = '<div>Content</div> and <span>more</span>';
				const result = tokenizer.tokenizeMarkdown(markdown);
				expect(result.words).toContain('Content');
				expect(result.words).toContain('and');
				expect(result.words).toContain('more');
			});
		});

		describe('complex documents', () => {
			it('should handle realistic markdown document', () => {
				const markdown = `---
title: My Document
---

# Introduction

This is a **test** document with [[wikilinks]] and [external links](https://example.com).

## Code Example

\`\`\`typescript
const x = 42;
\`\`\`

- List item
- [ ] Task item

> Quote text

Some \`inline code\` and normal text.`;

				const result = tokenizer.tokenizeMarkdown(markdown);
				
				// Should contain regular text
				expect(result.words).toContain('Introduction');
				expect(result.words).toContain('This');
				expect(result.words).toContain('test');
				expect(result.words).toContain('document');
				expect(result.words).toContain('wikilinks');
				expect(result.words).toContain('external');
				expect(result.words).toContain('links');
				
				// Should not contain code
				expect(result.words).not.toContain('const');
				
				// Should contain list items
				expect(result.words).toContain('List');
				expect(result.words).toContain('Task');
				
				// Should contain quotes
				expect(result.words).toContain('Quote');
			});
		});
	});

	describe('normalizeWord()', () => {
		it('should convert to lowercase', () => {
			expect(tokenizer.normalizeWord('HELLO')).toBe('hello');
			expect(tokenizer.normalizeWord('TeSt')).toBe('test');
		});

		it('should trim whitespace', () => {
			expect(tokenizer.normalizeWord('  hello  ')).toBe('hello');
			expect(tokenizer.normalizeWord('\thello\n')).toBe('hello');
		});

		it('should preserve unicode characters', () => {
			expect(tokenizer.normalizeWord('CAFÉ')).toBe('café');
			expect(tokenizer.normalizeWord('NAÏVE')).toBe('naïve');
		});

		it('should preserve hyphens and apostrophes', () => {
			expect(tokenizer.normalizeWord("DON'T")).toBe("don't");
			expect(tokenizer.normalizeWord('NON-URGENT')).toBe('non-urgent');
		});
	});

	describe('getStats()', () => {
		it('should return correct statistics', () => {
			const result = tokenizer.tokenize('test test hello world hello test');
			const stats = tokenizer.getStats(result);
			
			expect(stats.totalWords).toBe(6);
			expect(stats.uniqueWords).toBe(3);
			expect(stats.avgFrequency).toBe(2);
		});

		it('should handle empty results', () => {
			const result = { words: [], wordFrequency: new Map() };
			const stats = tokenizer.getStats(result);
			
			expect(stats.totalWords).toBe(0);
			expect(stats.uniqueWords).toBe(0);
			expect(stats.avgFrequency).toBe(0);
		});
	});

	describe('custom minWordLength', () => {
		it('should respect custom minimum word length', () => {
			const customTokenizer = new Tokenizer(3);
			const result = customTokenizer.tokenize('a ab abc abcd');
			
			expect(result.words).not.toContain('a');
			expect(result.words).not.toContain('ab');
			expect(result.words).toContain('abc');
			expect(result.words).toContain('abcd');
		});
	});
});

