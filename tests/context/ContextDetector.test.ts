import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ContextDetector } from '../../src/context/ContextDetector';
import { Editor, EditorPosition } from 'obsidian';

describe('ContextDetector', () => {
	let detector: ContextDetector;
	let mockEditor: any;

	beforeEach(() => {
		detector = new ContextDetector();

		// Create mock editor
		mockEditor = {
			lines: [] as string[],
			getLine: vi.fn((line: number) => mockEditor.lines[line] || ''),
			getValue: vi.fn(() => mockEditor.lines.join('\n')),
			lineCount: vi.fn(() => mockEditor.lines.length),
		};
	});

	describe('setEnabled()', () => {
		it('should enable context filtering by default', () => {
			mockEditor.lines = ['---', 'title: test', '---'];
			const cursor: EditorPosition = { line: 1, ch: 0 };

			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(true);
		});

		it('should disable all filtering when set to false', () => {
			detector.setEnabled(false);
			mockEditor.lines = ['---', 'title: test', '---'];
			const cursor: EditorPosition = { line: 1, ch: 0 };

			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(false);
		});

		it('should re-enable filtering when set back to true', () => {
			detector.setEnabled(false);
			detector.setEnabled(true);
			mockEditor.lines = ['---', 'title: test', '---'];
			const cursor: EditorPosition = { line: 1, ch: 0 };

			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(true);
		});
	});

	describe('Front Matter Detection', () => {
		it('should detect cursor inside front matter', () => {
			mockEditor.lines = ['---', 'title: My Note', 'tags: [test]', '---', 'Content here'];
			
			const cursor: EditorPosition = { line: 1, ch: 0 };
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(true);
		});

		it('should detect cursor on opening delimiter', () => {
			mockEditor.lines = ['---', 'title: test', '---'];
			
			const cursor: EditorPosition = { line: 0, ch: 0 };
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(true);
		});

		it('should detect cursor on closing delimiter', () => {
			mockEditor.lines = ['---', 'title: test', '---'];
			
			const cursor: EditorPosition = { line: 2, ch: 0 };
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(true);
		});

		it('should not detect cursor after front matter', () => {
			mockEditor.lines = ['---', 'title: test', '---', 'Content'];
			
			const cursor: EditorPosition = { line: 3, ch: 0 };
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(false);
		});

		it('should handle front matter at start of file', () => {
			mockEditor.lines = ['---', 'key: value', '---'];
			
			const cursor: EditorPosition = { line: 1, ch: 5 };
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(true);
		});

		it('should not detect front matter if not at start of file', () => {
			mockEditor.lines = ['Some content', '---', 'not front matter', '---'];
			
			const cursor: EditorPosition = { line: 2, ch: 0 };
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(false);
		});

		it('should handle front matter with blank lines before it', () => {
			mockEditor.lines = ['', '---', 'title: test', '---'];
			
			const cursor: EditorPosition = { line: 2, ch: 0 };
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(true);
		});

		it('should not detect incomplete front matter (no closing)', () => {
			mockEditor.lines = ['---', 'title: test', 'Content'];
			
			const cursor: EditorPosition = { line: 1, ch: 0 };
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(false);
		});

		it('should handle empty front matter', () => {
			mockEditor.lines = ['---', '---'];
			
			const cursor: EditorPosition = { line: 0, ch: 0 };
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(true);
		});
	});

	describe('Code Block Detection', () => {
		it('should detect cursor inside fenced code block', () => {
			mockEditor.lines = ['```javascript', 'const x = 1;', '```'];
			
			const cursor: EditorPosition = { line: 1, ch: 0 };
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(true);
		});

		it('should detect cursor on opening fence', () => {
			mockEditor.lines = ['```python', 'print("hello")', '```'];
			
			const cursor: EditorPosition = { line: 0, ch: 0 };
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(true);
		});

		it('should detect cursor on closing fence', () => {
			mockEditor.lines = ['```', 'code here', '```'];
			
			const cursor: EditorPosition = { line: 2, ch: 0 };
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(true);
		});

		it('should not detect cursor outside code block', () => {
			mockEditor.lines = ['```', 'code', '```', 'normal text'];
			
			const cursor: EditorPosition = { line: 3, ch: 0 };
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(false);
		});

		it('should handle code block without language specifier', () => {
			mockEditor.lines = ['```', 'generic code', '```'];
			
			const cursor: EditorPosition = { line: 1, ch: 0 };
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(true);
		});

		it('should handle multiple code blocks', () => {
			mockEditor.lines = [
				'Text',
				'```',
				'block1',
				'```',
				'More text',
				'```',
				'block2',
				'```'
			];
			
			// Inside first block
			expect(detector.shouldDisableAutocomplete(mockEditor, { line: 2, ch: 0 })).toBe(true);
			// Between blocks
			expect(detector.shouldDisableAutocomplete(mockEditor, { line: 4, ch: 0 })).toBe(false);
			// Inside second block
			expect(detector.shouldDisableAutocomplete(mockEditor, { line: 6, ch: 0 })).toBe(true);
		});

		it('should handle tilde fences', () => {
			mockEditor.lines = ['~~~', 'code with tildes', '~~~'];
			
			const cursor: EditorPosition = { line: 1, ch: 0 };
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(true);
		});

		it('should not match incomplete code blocks', () => {
			mockEditor.lines = ['```', 'unclosed code block'];
			
			const cursor: EditorPosition = { line: 1, ch: 0 };
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(false);
		});

		it('should handle indented fence markers', () => {
			mockEditor.lines = ['  ```javascript', '  const x = 1;', '  ```'];
			
			const cursor: EditorPosition = { line: 1, ch: 0 };
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(true);
		});
	});

	describe('Inline Code Detection', () => {
		it('should detect cursor inside inline code', () => {
			mockEditor.lines = ['This is `inline code` here'];
			
			const cursor: EditorPosition = { line: 0, ch: 10 };
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(true);
		});

		it('should detect cursor on opening backtick', () => {
			mockEditor.lines = ['This is `code` here'];
			
			const cursor: EditorPosition = { line: 0, ch: 8 };
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(true);
		});

		it('should detect cursor on closing backtick', () => {
			mockEditor.lines = ['This is `code` here'];
			
			const cursor: EditorPosition = { line: 0, ch: 13 };
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(true);
		});

		it('should not detect cursor outside inline code', () => {
			mockEditor.lines = ['This is `code` here'];
			
			const cursor: EditorPosition = { line: 0, ch: 0 };
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(false);
		});

		it('should handle multiple inline code spans on same line', () => {
			mockEditor.lines = ['Text `code1` middle `code2` end'];
			
			// Inside first span
			expect(detector.shouldDisableAutocomplete(mockEditor, { line: 0, ch: 6 })).toBe(true);
			// Between spans
			expect(detector.shouldDisableAutocomplete(mockEditor, { line: 0, ch: 16 })).toBe(false);
			// Inside second span
			expect(detector.shouldDisableAutocomplete(mockEditor, { line: 0, ch: 25 })).toBe(true);
		});

		it('should handle empty inline code', () => {
			mockEditor.lines = ['Text `` empty'];
			
			const cursor: EditorPosition = { line: 0, ch: 5 };
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(true);
		});

		it('should not match unpaired backticks', () => {
			mockEditor.lines = ['Text with single ` backtick'];
			
			const cursor: EditorPosition = { line: 0, ch: 20 };
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(false);
		});
	});

	describe('Wiki Link Detection', () => {
		it('should detect cursor inside wiki link', () => {
			mockEditor.lines = ['This is [[My Link]] here'];
			
			const cursor: EditorPosition = { line: 0, ch: 11 };
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(true);
		});

		it('should detect cursor on opening brackets', () => {
			mockEditor.lines = ['[[Link]]'];
			
			const cursor: EditorPosition = { line: 0, ch: 0 };
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(true);
		});

		it('should detect cursor on closing brackets', () => {
			mockEditor.lines = ['[[Link]]'];
			
			const cursor: EditorPosition = { line: 0, ch: 7 };
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(true);
		});

		it('should not detect cursor outside wiki link', () => {
			mockEditor.lines = ['Before [[Link]] after'];
			
			const cursor: EditorPosition = { line: 0, ch: 0 };
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(false);
		});

		it('should handle wiki links with aliases', () => {
			mockEditor.lines = ['[[Page|Display Text]]'];
			
			const cursor: EditorPosition = { line: 0, ch: 10 };
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(true);
		});

		it('should handle multiple wiki links on same line', () => {
			mockEditor.lines = ['[[Link1]] text [[Link2]]'];
			
			// Inside first link
			expect(detector.shouldDisableAutocomplete(mockEditor, { line: 0, ch: 3 })).toBe(true);
			// Between links
			expect(detector.shouldDisableAutocomplete(mockEditor, { line: 0, ch: 12 })).toBe(false);
			// Inside second link
			expect(detector.shouldDisableAutocomplete(mockEditor, { line: 0, ch: 20 })).toBe(true);
		});

		it('should not match incomplete wiki links', () => {
			mockEditor.lines = ['[[Unclosed link'];
			
			const cursor: EditorPosition = { line: 0, ch: 5 };
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(false);
		});

		it('should handle nested brackets', () => {
			mockEditor.lines = ['[[Link [with] brackets]]'];
			
			const cursor: EditorPosition = { line: 0, ch: 10 };
			// Only detects the outer wiki link
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(true);
		});
	});

	describe('HTML Comment Detection', () => {
		it('should detect cursor inside HTML comment', () => {
			mockEditor.lines = ['This is <!-- comment --> here'];
			
			const cursor: EditorPosition = { line: 0, ch: 15 };
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(true);
		});

		it('should detect cursor on opening delimiter', () => {
			mockEditor.lines = ['<!-- comment -->'];
			
			const cursor: EditorPosition = { line: 0, ch: 0 };
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(true);
		});

		it('should detect cursor on closing delimiter', () => {
			mockEditor.lines = ['<!-- comment -->'];
			
			const cursor: EditorPosition = { line: 0, ch: 15 };
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(true);
		});

		it('should not detect cursor outside HTML comment', () => {
			mockEditor.lines = ['Before <!-- comment --> after'];
			
			const cursor: EditorPosition = { line: 0, ch: 0 };
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(false);
		});

		it('should handle multiple HTML comments on same line', () => {
			mockEditor.lines = ['<!-- c1 --> text <!-- c2 -->'];
			
			// Inside first comment
			expect(detector.shouldDisableAutocomplete(mockEditor, { line: 0, ch: 5 })).toBe(true);
			// Between comments
			expect(detector.shouldDisableAutocomplete(mockEditor, { line: 0, ch: 13 })).toBe(false);
			// Inside second comment
			expect(detector.shouldDisableAutocomplete(mockEditor, { line: 0, ch: 22 })).toBe(true);
		});

		it('should not match incomplete HTML comments', () => {
			mockEditor.lines = ['<!-- unclosed comment'];
			
			const cursor: EditorPosition = { line: 0, ch: 10 };
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(false);
		});

		it('should handle empty HTML comments', () => {
			mockEditor.lines = ['<!---->'];
			
			const cursor: EditorPosition = { line: 0, ch: 3 };
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(true);
		});
	});

	describe('Tag Detection', () => {
		it('should detect cursor inside a tag', () => {
			mockEditor.lines = ['This is a #tag here'];
			
			const cursor: EditorPosition = { line: 0, ch: 13 };
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(true);
		});

		it('should detect cursor right after # (before tag characters)', () => {
			mockEditor.lines = ['Text with #tag here'];
			
			const cursor: EditorPosition = { line: 0, ch: 11 };
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(true);
		});

		it('should not detect headings as tags', () => {
			mockEditor.lines = ['# Heading'];
			
			const cursor: EditorPosition = { line: 0, ch: 2 };
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(false);
		});

		it('should not detect headings with multiple # as tags', () => {
			mockEditor.lines = ['## Heading'];
			
			const cursor: EditorPosition = { line: 0, ch: 3 };
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(false);
		});

		it('should handle nested tags with forward slash', () => {
			mockEditor.lines = ['This is #parent/child tag'];
			
			const cursor: EditorPosition = { line: 0, ch: 20 };
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(true);
		});

		it('should handle tags with hyphens and underscores', () => {
			mockEditor.lines = ['#my-tag_name here'];
			
			const cursor: EditorPosition = { line: 0, ch: 8 };
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(true);
		});

		it('should handle multiple tags on same line', () => {
			mockEditor.lines = ['#tag1 text #tag2 more'];
			
			// Inside first tag
			expect(detector.shouldDisableAutocomplete(mockEditor, { line: 0, ch: 3 })).toBe(true);
			// Between tags
			expect(detector.shouldDisableAutocomplete(mockEditor, { line: 0, ch: 10 })).toBe(false);
			// Inside second tag
			expect(detector.shouldDisableAutocomplete(mockEditor, { line: 0, ch: 15 })).toBe(true);
		});

		it('should handle tag at start of line (not a heading)', () => {
			mockEditor.lines = ['#tag at start'];
			
			const cursor: EditorPosition = { line: 0, ch: 3 };
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(true);
		});

		it('should handle tag after whitespace at line start', () => {
			mockEditor.lines = ['  #tag indented'];
			
			const cursor: EditorPosition = { line: 0, ch: 5 };
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(true);
		});

		it('should handle tag at end of line', () => {
			mockEditor.lines = ['Text with #tag'];
			
			const cursor: EditorPosition = { line: 0, ch: 13 };
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(true);
		});

		it('should handle tag with numbers', () => {
			mockEditor.lines = ['#tag123 here'];
			
			const cursor: EditorPosition = { line: 0, ch: 6 };
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(true);
		});

		it('should not detect # followed by space as tag', () => {
			mockEditor.lines = ['Text # space'];
			
			const cursor: EditorPosition = { line: 0, ch: 6 };
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(false);
		});
	});

	describe('Combined Context Detection', () => {
		it('should detect code blocks after front matter', () => {
			mockEditor.lines = [
				'---',
				'title: test',
				'---',
				'Content',
				'```',
				'code',
				'```'
			];
			
			// In front matter
			expect(detector.shouldDisableAutocomplete(mockEditor, { line: 1, ch: 0 })).toBe(true);
			// In content (not disabled)
			expect(detector.shouldDisableAutocomplete(mockEditor, { line: 3, ch: 0 })).toBe(false);
			// In code block
			expect(detector.shouldDisableAutocomplete(mockEditor, { line: 5, ch: 0 })).toBe(true);
		});

		it('should handle inline code with wiki links', () => {
			mockEditor.lines = ['Text `code [[link]]` more'];
			
			// Inside inline code (takes precedence)
			expect(detector.shouldDisableAutocomplete(mockEditor, { line: 0, ch: 10 })).toBe(true);
		});

		it('should detect wiki links outside code blocks', () => {
			mockEditor.lines = [
				'Normal [[link]]',
				'```',
				'code',
				'```',
				'Another [[link]]'
			];
			
			// Wiki link before code
			expect(detector.shouldDisableAutocomplete(mockEditor, { line: 0, ch: 10 })).toBe(true);
			// Inside code
			expect(detector.shouldDisableAutocomplete(mockEditor, { line: 2, ch: 0 })).toBe(true);
			// Wiki link after code
			expect(detector.shouldDisableAutocomplete(mockEditor, { line: 4, ch: 12 })).toBe(true);
		});

		it('should not disable in normal markdown content', () => {
			mockEditor.lines = [
				'# Heading',
				'',
				'Normal paragraph with some text.',
				'',
				'- List item',
				'- Another item'
			];
			
			expect(detector.shouldDisableAutocomplete(mockEditor, { line: 0, ch: 5 })).toBe(false);
			expect(detector.shouldDisableAutocomplete(mockEditor, { line: 2, ch: 15 })).toBe(false);
			expect(detector.shouldDisableAutocomplete(mockEditor, { line: 4, ch: 5 })).toBe(false);
		});
	});

	describe('Caching', () => {
		it('should cache document structure', () => {
			mockEditor.lines = [
				'---',
				'title: test',
				'---',
				'Normal text here'
			];
			
			// First call - builds cache
			const firstResult = detector.shouldDisableAutocomplete(mockEditor, { line: 1, ch: 0 });
			expect(firstResult).toBe(true);
			
			// Second call with different cursor - should reuse cached structure
			const secondResult = detector.shouldDisableAutocomplete(mockEditor, { line: 3, ch: 0 });
			expect(secondResult).toBe(false);
			
			// Third call - should still use cache
			const thirdResult = detector.shouldDisableAutocomplete(mockEditor, { line: 1, ch: 5 });
			expect(thirdResult).toBe(true);
			
			// All calls should work correctly with caching
			expect(firstResult).toBe(true);
			expect(secondResult).toBe(false);
			expect(thirdResult).toBe(true);
		});

		it('should invalidate cache when content changes', () => {
			mockEditor.lines = ['---', 'title: test', '---'];
			
			const cursor: EditorPosition = { line: 1, ch: 0 };
			
			// First call
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(true);
			
			// Change content
			mockEditor.lines = ['Normal text'];
			
			// Should detect change and return false
			expect(detector.shouldDisableAutocomplete(mockEditor, cursor)).toBe(false);
		});

		it('should clear cache when clearCache() is called', () => {
			mockEditor.lines = ['```', 'code', '```'];
			
			detector.shouldDisableAutocomplete(mockEditor, { line: 1, ch: 0 });
			
			detector.clearCache();
			
			// Cache should be empty, will rebuild on next call
			expect(detector.shouldDisableAutocomplete(mockEditor, { line: 1, ch: 0 })).toBe(true);
		});
	});
});

