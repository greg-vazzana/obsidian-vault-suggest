import { describe, it, expect, beforeEach, vi } from 'vitest';
import { CapitalizationService } from '../../src/editor/CapitalizationService';
import { ContextDetector } from '../../src/context/ContextDetector';
import { Editor, EditorPosition } from 'obsidian';

/**
 * Mock Editor implementation for testing
 */
class MockEditor {
	private lines: string[] = [];
	private cursorPos: EditorPosition = { line: 0, ch: 0 };

	constructor(content: string) {
		this.lines = content.split('\n');
	}

	getLine(lineNum: number): string {
		return this.lines[lineNum] || '';
	}

	getValue(): string {
		return this.lines.join('\n');
	}

	getCursor(): EditorPosition {
		return this.cursorPos;
	}

	setCursor(pos: EditorPosition): void {
		this.cursorPos = pos;
	}

	replaceRange(text: string, from: EditorPosition, to: EditorPosition): void {
		const line = this.lines[from.line];
		this.lines[from.line] = line.substring(0, from.ch) + text + line.substring(to.ch);
	}

	lineCount(): number {
		return this.lines.length;
	}

	setContent(content: string): void {
		this.lines = content.split('\n');
	}

	getLines(): string[] {
		return this.lines;
	}
}

describe('CapitalizationService', () => {
	let service: CapitalizationService;
	let contextDetector: ContextDetector;
	let mockEditor: MockEditor;

	beforeEach(() => {
		contextDetector = new ContextDetector();
		service = new CapitalizationService(contextDetector);
		mockEditor = new MockEditor('');
	});

	describe('Basic Capitalization', () => {
		it('should capitalize first word on a plain line', () => {
			mockEditor.setContent('hello world');
			const cursor: EditorPosition = { line: 0, ch: 5 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).not.toBeNull();
			expect(result?.currentWord).toBe('hello');
			expect(result?.capitalizedWord).toBe('Hello');
		});

		it('should not capitalize if already capitalized', () => {
			mockEditor.setContent('Hello world');
			const cursor: EditorPosition = { line: 0, ch: 5 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});

		it('should capitalize word after leading whitespace', () => {
			mockEditor.setContent('   hello world');
			const cursor: EditorPosition = { line: 0, ch: 8 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).not.toBeNull();
			expect(result?.currentWord).toBe('hello');
			expect(result?.capitalizedWord).toBe('Hello');
		});

		it('should return null for empty lines', () => {
			mockEditor.setContent('');
			const cursor: EditorPosition = { line: 0, ch: 0 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});

		it('should return null for lines with only whitespace', () => {
			mockEditor.setContent('   ');
			const cursor: EditorPosition = { line: 0, ch: 3 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});
	});

	describe('Bullet Points', () => {
		it('should capitalize after dash bullet', () => {
			mockEditor.setContent('- hello world');
			const cursor: EditorPosition = { line: 0, ch: 5 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).not.toBeNull();
			expect(result?.currentWord).toBe('hello');
		});

		it('should capitalize after asterisk bullet', () => {
			mockEditor.setContent('* hello world');
			const cursor: EditorPosition = { line: 0, ch: 5 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).not.toBeNull();
			expect(result?.currentWord).toBe('hello');
		});

		it('should capitalize after plus bullet', () => {
			mockEditor.setContent('+ hello world');
			const cursor: EditorPosition = { line: 0, ch: 5 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).not.toBeNull();
			expect(result?.currentWord).toBe('hello');
		});

		it('should not capitalize with multiple spaces after bullet', () => {
			mockEditor.setContent('-  hello world');
			const cursor: EditorPosition = { line: 0, ch: 6 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});

		it('should capitalize indented bullets', () => {
			mockEditor.setContent('  - hello world');
			const cursor: EditorPosition = { line: 0, ch: 7 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).not.toBeNull();
			expect(result?.currentWord).toBe('hello');
		});
	});

	describe('Numbered Lists', () => {
		it('should capitalize after single digit list', () => {
			mockEditor.setContent('1. hello world');
			const cursor: EditorPosition = { line: 0, ch: 6 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).not.toBeNull();
			expect(result?.currentWord).toBe('hello');
		});

		it('should capitalize after multi-digit list', () => {
			mockEditor.setContent('42. hello world');
			const cursor: EditorPosition = { line: 0, ch: 7 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).not.toBeNull();
			expect(result?.currentWord).toBe('hello');
		});

		it('should not capitalize with multiple spaces after numbered list', () => {
			mockEditor.setContent('1.  hello world');
			const cursor: EditorPosition = { line: 0, ch: 7 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});
	});

	describe('Task Lists', () => {
		it('should capitalize after unchecked task', () => {
			mockEditor.setContent('- [ ] hello world');
			const cursor: EditorPosition = { line: 0, ch: 10 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).not.toBeNull();
			expect(result?.currentWord).toBe('hello');
		});

		it('should capitalize after checked task (lowercase x)', () => {
			mockEditor.setContent('- [x] hello world');
			const cursor: EditorPosition = { line: 0, ch: 10 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).not.toBeNull();
			expect(result?.currentWord).toBe('hello');
		});

		it('should capitalize after checked task (uppercase X)', () => {
			mockEditor.setContent('- [X] hello world');
			const cursor: EditorPosition = { line: 0, ch: 10 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).not.toBeNull();
			expect(result?.currentWord).toBe('hello');
		});
	});

	describe('Headings', () => {
		it('should capitalize after H1 heading', () => {
			mockEditor.setContent('# hello world');
			const cursor: EditorPosition = { line: 0, ch: 5 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).not.toBeNull();
			expect(result?.currentWord).toBe('hello');
		});

		it('should capitalize after H2 heading', () => {
			mockEditor.setContent('## hello world');
			const cursor: EditorPosition = { line: 0, ch: 6 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).not.toBeNull();
			expect(result?.currentWord).toBe('hello');
		});

		it('should capitalize after H6 heading', () => {
			mockEditor.setContent('###### hello world');
			const cursor: EditorPosition = { line: 0, ch: 10 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).not.toBeNull();
			expect(result?.currentWord).toBe('hello');
		});
	});

	describe('Blockquotes and Callouts', () => {
		it('should capitalize after blockquote', () => {
			mockEditor.setContent('> hello world');
			const cursor: EditorPosition = { line: 0, ch: 5 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).not.toBeNull();
			expect(result?.currentWord).toBe('hello');
		});

		it('should capitalize callout title', () => {
			mockEditor.setContent('> [!note] important information');
			const cursor: EditorPosition = { line: 0, ch: 15 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).not.toBeNull();
			expect(result?.currentWord).toBe('important');
		});

		it('should capitalize after callout on continuation line', () => {
			mockEditor.setContent('> [!note]\n> hello world');
			const cursor: EditorPosition = { line: 1, ch: 5 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).not.toBeNull();
			expect(result?.currentWord).toBe('hello');
		});
	});

	describe('Bold and Italic Text', () => {
		it('should capitalize bold text at start of line', () => {
			mockEditor.setContent('**hello** world');
			const cursor: EditorPosition = { line: 0, ch: 5 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).not.toBeNull();
			expect(result?.currentWord).toBe('hello');
		});

		it('should capitalize italic text at start of line', () => {
			mockEditor.setContent('*hello* world');
			const cursor: EditorPosition = { line: 0, ch: 4 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).not.toBeNull();
			expect(result?.currentWord).toBe('hello');
		});

		it('should capitalize text with underscore bold', () => {
			mockEditor.setContent('__hello__ world');
			const cursor: EditorPosition = { line: 0, ch: 5 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).not.toBeNull();
			expect(result?.currentWord).toBe('hello');
		});

		it('should capitalize text with underscore italic', () => {
			mockEditor.setContent('_hello_ world');
			const cursor: EditorPosition = { line: 0, ch: 4 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).not.toBeNull();
			expect(result?.currentWord).toBe('hello');
		});

		it('should capitalize in markdown list with bold', () => {
			mockEditor.setContent('- **hello** world');
			const cursor: EditorPosition = { line: 0, ch: 7 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).not.toBeNull();
			expect(result?.currentWord).toBe('hello');
		});
	});

	describe('Code Blocks and Inline Code', () => {
		it('should not capitalize in code block', () => {
			mockEditor.setContent('```\nhello world\n```');
			const cursor: EditorPosition = { line: 1, ch: 5 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});

		it('should not capitalize in inline code', () => {
			mockEditor.setContent('`hello` world');
			const cursor: EditorPosition = { line: 0, ch: 3 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});
	});

	describe('Horizontal Rules', () => {
		it('should not capitalize horizontal rule with dashes', () => {
			mockEditor.setContent('---');
			const cursor: EditorPosition = { line: 0, ch: 3 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});

		it('should not capitalize horizontal rule with asterisks', () => {
			mockEditor.setContent('***');
			const cursor: EditorPosition = { line: 0, ch: 3 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});

		it('should not capitalize horizontal rule with underscores', () => {
			mockEditor.setContent('___');
			const cursor: EditorPosition = { line: 0, ch: 3 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});

		it('should not capitalize long horizontal rule', () => {
			mockEditor.setContent('----------');
			const cursor: EditorPosition = { line: 0, ch: 5 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});
	});

	describe('Tables', () => {
		it('should not capitalize in table header', () => {
			mockEditor.setContent('| header | another |');
			const cursor: EditorPosition = { line: 0, ch: 5 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});

		it('should not capitalize in table row', () => {
			mockEditor.setContent('| cell | data |');
			const cursor: EditorPosition = { line: 0, ch: 4 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});
	});

	describe('Paste Detection', () => {
		it('should not capitalize immediately after paste', () => {
			mockEditor.setContent('hello world');
			const cursor: EditorPosition = { line: 0, ch: 5 };

			service.markPaste();
			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});

		it('should capitalize after paste detection window expires', async () => {
			mockEditor.setContent('hello world');
			const cursor: EditorPosition = { line: 0, ch: 5 };

			service.markPaste();
			
			// Wait for paste detection window to expire (100ms + buffer)
			await new Promise(resolve => setTimeout(resolve, 150));
			
			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).not.toBeNull();
		});
	});

	describe('Enabled/Disabled State', () => {
		it('should not capitalize when disabled', () => {
			mockEditor.setContent('hello world');
			const cursor: EditorPosition = { line: 0, ch: 5 };

			service.setEnabled(false);
			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});

		it('should capitalize when re-enabled', () => {
			mockEditor.setContent('hello world');
			const cursor: EditorPosition = { line: 0, ch: 5 };

			service.setEnabled(false);
			service.setEnabled(true);
			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).not.toBeNull();
		});
	});

	describe('Apply Capitalization', () => {
		it('should apply capitalization and update cursor', () => {
			mockEditor.setContent('hello world');
			const cursor: EditorPosition = { line: 0, ch: 5 };

			const info = service.shouldCapitalize(mockEditor as any, cursor);
			expect(info).not.toBeNull();

			if (info) {
				service.applyCapitalization(mockEditor as any, info);
				expect(mockEditor.getLine(0)).toBe('Hello world');
			}
		});

		it('should maintain cursor position after capitalization', () => {
			mockEditor.setContent('hello world');
			const cursor: EditorPosition = { line: 0, ch: 5 };
			mockEditor.setCursor(cursor);

			const info = service.shouldCapitalize(mockEditor as any, cursor);
			
			if (info) {
				service.applyCapitalization(mockEditor as any, info);
				const newCursor = mockEditor.getCursor();
				expect(newCursor.ch).toBe(5); // Should be at end of "Hello"
			}
		});

		it('should not move cursor when it is after the first word', () => {
			mockEditor.setContent('hello world');
			const cursor: EditorPosition = { line: 0, ch: 11 }; // After "world"
			mockEditor.setCursor(cursor);

			const info = service.shouldCapitalize(mockEditor as any, cursor);
			
			if (info) {
				service.applyCapitalization(mockEditor as any, info);
				const newCursor = mockEditor.getCursor();
				expect(newCursor.ch).toBe(11); // Should stay at end of line
				expect(mockEditor.getLine(0)).toBe('Hello world');
			}
		});
	});

	describe('Edge Cases', () => {
		it('should handle single character words', () => {
			mockEditor.setContent('a word');
			const cursor: EditorPosition = { line: 0, ch: 1 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).not.toBeNull();
			expect(result?.currentWord).toBe('a');
			expect(result?.capitalizedWord).toBe('A');
		});

		it('should handle unicode characters', () => {
			mockEditor.setContent('café');
			const cursor: EditorPosition = { line: 0, ch: 3 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).not.toBeNull();
			expect(result?.currentWord).toBe('café');
			expect(result?.capitalizedWord).toBe('Café');
		});

		it('should handle words with apostrophes', () => {
			mockEditor.setContent("don't");
			const cursor: EditorPosition = { line: 0, ch: 3 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).not.toBeNull();
			expect(result?.currentWord).toBe("don't");
			expect(result?.capitalizedWord).toBe("Don't");
		});

		it('should handle words with hyphens', () => {
			mockEditor.setContent('well-known');
			const cursor: EditorPosition = { line: 0, ch: 5 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).not.toBeNull();
			expect(result?.currentWord).toBe('well-known');
			expect(result?.capitalizedWord).toBe('Well-known');
		});

		it('should capitalize even when cursor is after the first word', () => {
			mockEditor.setContent('hello world');
			const cursor: EditorPosition = { line: 0, ch: 8 }; // In "world"

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).not.toBeNull();
			expect(result?.currentWord).toBe('hello');
			expect(result?.capitalizedWord).toBe('Hello');
		});
	});

	describe('Complex Markdown Combinations', () => {
		it('should capitalize in nested list with task', () => {
			mockEditor.setContent('  - [ ] hello world');
			const cursor: EditorPosition = { line: 0, ch: 12 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).not.toBeNull();
			expect(result?.currentWord).toBe('hello');
		});

		it('should capitalize blockquote with bold', () => {
			mockEditor.setContent('> **hello** world');
			const cursor: EditorPosition = { line: 0, ch: 7 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).not.toBeNull();
			expect(result?.currentWord).toBe('hello');
		});

		it('should capitalize numbered list with bold', () => {
			mockEditor.setContent('1. **hello** world');
			const cursor: EditorPosition = { line: 0, ch: 8 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).not.toBeNull();
			expect(result?.currentWord).toBe('hello');
		});
	});

	describe('Tags', () => {
		it('should not capitalize tags at start of line', () => {
			mockEditor.setContent('#some-tag');
			const cursor: EditorPosition = { line: 0, ch: 5 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});

		it('should not capitalize multi-word tags', () => {
			mockEditor.setContent('#project-alpha');
			const cursor: EditorPosition = { line: 0, ch: 10 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});

		it('should not capitalize tags with underscores', () => {
			mockEditor.setContent('#my_tag_name');
			const cursor: EditorPosition = { line: 0, ch: 8 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});

		it('should not capitalize tags followed by text', () => {
			mockEditor.setContent('#tag some text');
			const cursor: EditorPosition = { line: 0, ch: 3 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});

		it('should not capitalize tags with leading whitespace', () => {
			mockEditor.setContent('  #some-tag');
			const cursor: EditorPosition = { line: 0, ch: 7 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});

		it('should capitalize normal heading but not tag', () => {
			// Heading should capitalize
			mockEditor.setContent('# hello world');
			const cursor: EditorPosition = { line: 0, ch: 5 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).not.toBeNull();
			expect(result?.currentWord).toBe('hello');

			// Tag should not capitalize
			mockEditor.setContent('#hello-world');
			const cursor2: EditorPosition = { line: 0, ch: 5 };

			const result2 = service.shouldCapitalize(mockEditor as any, cursor2);

			expect(result2).toBeNull();
		});
	});

	describe('URLs', () => {
		it('should not capitalize http:// URLs at start of line', () => {
			mockEditor.setContent('http://cnn.com');
			const cursor: EditorPosition = { line: 0, ch: 4 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});

		it('should not capitalize https:// URLs at start of line', () => {
			mockEditor.setContent('https://example.com');
			const cursor: EditorPosition = { line: 0, ch: 5 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});

		it('should not capitalize ftp:// URLs at start of line', () => {
			mockEditor.setContent('ftp://files.example.com');
			const cursor: EditorPosition = { line: 0, ch: 3 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});

		it('should not capitalize www. URLs at start of line', () => {
			mockEditor.setContent('www.example.com');
			const cursor: EditorPosition = { line: 0, ch: 3 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});

		it('should not capitalize URLs with leading whitespace', () => {
			mockEditor.setContent('  http://example.com');
			const cursor: EditorPosition = { line: 0, ch: 6 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});

		it('should not capitalize URLs in bullet lists', () => {
			mockEditor.setContent('- http://example.com');
			const cursor: EditorPosition = { line: 0, ch: 6 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});

		it('should not capitalize URLs in numbered lists', () => {
			mockEditor.setContent('1. https://example.com');
			const cursor: EditorPosition = { line: 0, ch: 8 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});

		it('should capitalize regular text that looks like URL scheme but is not', () => {
			// "http" followed by space or other text (not ://)
			mockEditor.setContent('http file transfer');
			const cursor: EditorPosition = { line: 0, ch: 4 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).not.toBeNull();
			expect(result?.currentWord).toBe('http');
			expect(result?.capitalizedWord).toBe('Http');
		});
	});

	describe('Email Addresses', () => {
		it('should not capitalize email addresses at start of line', () => {
			mockEditor.setContent('john.doe@example.com is my email');
			const cursor: EditorPosition = { line: 0, ch: 4 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});

		it('should not capitalize emails with different domains', () => {
			mockEditor.setContent('user@gmail.com sent a message');
			const cursor: EditorPosition = { line: 0, ch: 4 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});

		it('should not capitalize emails with numbers and dots', () => {
			mockEditor.setContent('user.name123@test.co.uk');
			const cursor: EditorPosition = { line: 0, ch: 8 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});

		it('should not capitalize emails with leading whitespace', () => {
			mockEditor.setContent('  contact@example.com');
			const cursor: EditorPosition = { line: 0, ch: 9 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});

		it('should not capitalize emails in bullet lists', () => {
			mockEditor.setContent('- support@company.com');
			const cursor: EditorPosition = { line: 0, ch: 9 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});
	});

	describe('Markdown Links', () => {
		it('should not capitalize markdown link text', () => {
			mockEditor.setContent('[click here](https://example.com)');
			const cursor: EditorPosition = { line: 0, ch: 4 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});

		it('should not capitalize markdown image alt text', () => {
			mockEditor.setContent('![image description](image.png)');
			const cursor: EditorPosition = { line: 0, ch: 5 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});

		it('should not capitalize Obsidian wiki links', () => {
			mockEditor.setContent('[[note name]] is important');
			const cursor: EditorPosition = { line: 0, ch: 5 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});

		it('should not capitalize Obsidian embeds', () => {
			mockEditor.setContent('![[embedded note]]');
			const cursor: EditorPosition = { line: 0, ch: 6 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});

		it('should not capitalize embedded images', () => {
			mockEditor.setContent('![[image.png]]');
			const cursor: EditorPosition = { line: 0, ch: 5 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});

		it('should not capitalize wiki links with paths', () => {
			mockEditor.setContent('[[folder/subfolder/note]]');
			const cursor: EditorPosition = { line: 0, ch: 5 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});

		it('should not capitalize markdown links in lists', () => {
			mockEditor.setContent('- [link text](url)');
			const cursor: EditorPosition = { line: 0, ch: 5 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});

		it('should not capitalize links with leading whitespace', () => {
			mockEditor.setContent('  [read more](https://example.com)');
			const cursor: EditorPosition = { line: 0, ch: 5 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});
	});

	describe('File Paths', () => {
		it('should not capitalize Unix absolute paths', () => {
			mockEditor.setContent('/usr/local/bin is the directory');
			const cursor: EditorPosition = { line: 0, ch: 3 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});

		it('should not capitalize Unix home directory paths', () => {
			mockEditor.setContent('~/Documents/notes.md');
			const cursor: EditorPosition = { line: 0, ch: 5 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});

		it('should not capitalize relative paths with ./', () => {
			mockEditor.setContent('./relative/path/file.txt');
			const cursor: EditorPosition = { line: 0, ch: 5 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});

		it('should not capitalize relative paths with ../', () => {
			mockEditor.setContent('../parent/directory');
			const cursor: EditorPosition = { line: 0, ch: 5 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});

		it('should not capitalize Windows paths with backslashes', () => {
			mockEditor.setContent('c:\\Windows\\System32');
			const cursor: EditorPosition = { line: 0, ch: 1 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});

		it('should not capitalize Windows paths with forward slashes', () => {
			mockEditor.setContent('c:/Program Files/App');
			const cursor: EditorPosition = { line: 0, ch: 1 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});

		it('should not capitalize Windows UNC paths', () => {
			mockEditor.setContent('\\\\server\\share\\folder');
			const cursor: EditorPosition = { line: 0, ch: 5 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});

		it('should not capitalize file paths with leading whitespace', () => {
			mockEditor.setContent('  /etc/config');
			const cursor: EditorPosition = { line: 0, ch: 5 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});

		it('should not capitalize file paths in bullet lists', () => {
			mockEditor.setContent('- /var/log/system.log');
			const cursor: EditorPosition = { line: 0, ch: 5 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});

		it('should not capitalize relative paths in numbered lists', () => {
			mockEditor.setContent('1. ./config/settings.json');
			const cursor: EditorPosition = { line: 0, ch: 6 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).toBeNull();
		});

		it('should capitalize regular text that looks like path but is not', () => {
			// Single letter followed by space (not a Windows drive)
			mockEditor.setContent('c program is running');
			const cursor: EditorPosition = { line: 0, ch: 1 };

			const result = service.shouldCapitalize(mockEditor as any, cursor);

			expect(result).not.toBeNull();
			expect(result?.currentWord).toBe('c');
			expect(result?.capitalizedWord).toBe('C');
		});
	});
});

