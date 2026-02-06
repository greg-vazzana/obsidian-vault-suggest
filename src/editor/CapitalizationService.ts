import { Editor, EditorPosition, EditorChange } from 'obsidian';
import { ContextDetector } from '../context/ContextDetector';
import { WordUtils } from '../utils/WordUtils';

/**
 * Service to handle automatic capitalization of the first word on a line
 * Respects markdown syntax and skips code blocks, inline code, and pasted text
 */
export class CapitalizationService {
	private contextDetector: ContextDetector;
	private enabled: boolean = true;
	private lastPasteTime: number = 0;
	private readonly PASTE_DETECTION_WINDOW = 100; // ms to consider an edit as paste

	constructor(contextDetector: ContextDetector) {
		this.contextDetector = contextDetector;
	}

	/**
	 * Set whether auto-capitalization is enabled
	 */
	setEnabled(enabled: boolean): void {
		this.enabled = enabled;
	}

	/**
	 * Mark that a paste event occurred
	 */
	markPaste(): void {
		this.lastPasteTime = Date.now();
	}

	/**
	 * Check if we should capitalize at the current cursor position
	 * @returns The capitalization info if capitalization should occur, null otherwise
	 */
	shouldCapitalize(editor: Editor, cursor: EditorPosition): CapitalizationInfo | null {
		// Check if enabled
		if (!this.enabled) {
			return null;
		}

		// Check if this was a paste event (within detection window)
		if (Date.now() - this.lastPasteTime < this.PASTE_DETECTION_WINDOW) {
			return null;
		}

		// Check if in code block or inline code
		if (this.contextDetector.shouldDisableAutocomplete(editor, cursor)) {
			return null;
		}

		const line = editor.getLine(cursor.line);
		
		// Get the first word on the line
		const firstWordInfo = this.findFirstWord(line);
		
		if (!firstWordInfo) {
			return null;
		}

		// Check if the first word needs capitalization
		const firstChar = firstWordInfo.word.charAt(0);
		
		// Check if already capitalized
		if (firstChar === firstChar.toUpperCase()) {
			return null;
		}

		// Check for contexts where we shouldn't capitalize
		if (this.shouldSkipCapitalization(line, firstWordInfo)) {
			return null;
		}

		return {
			line: cursor.line,
			wordStart: firstWordInfo.start,
			wordEnd: firstWordInfo.end,
			currentWord: firstWordInfo.word,
			capitalizedWord: this.capitalizeWord(firstWordInfo.word)
		};
	}

	/**
	 * Find the first word on a line, skipping markdown syntax
	 */
	private findFirstWord(line: string): { word: string; start: number; end: number } | null {
		let i = 0;
		const len = line.length;

		// Skip leading whitespace
		while (i < len && /\s/.test(line[i])) {
			i++;
		}

		if (i >= len) {
			return null;
		}

		// Skip markdown syntax at the start of the line
		const markdownStart = i;
		
		// Keep skipping markdown syntax until we can't skip any more
		// This handles combinations like "- **hello**" or "> **hello**"
		let prevI = -1;
		while (prevI !== i && i < len) {
			prevI = i;
			i = this.skipMarkdownSyntax(line, i);
			
			// Check for multiple spaces after markdown syntax (should not capitalize)
			const spacesAfterMarkdown = this.countSpaces(line, i);
			if (spacesAfterMarkdown > 1) {
				return null;
			}
			
			// Skip any whitespace after this markdown element
			while (i < len && /\s/.test(line[i])) {
				i++;
			}
		}

		if (i >= len) {
			return null;
		}

		// Check for table syntax (starting with |)
		if (line[markdownStart] === '|') {
			// This is a table - check if it's a header row by looking for a separator pattern
			// For simplicity, we'll skip all table rows for now
			// A better implementation would check if the next line contains |---|---| pattern
			return null;
		}

		// Now we're at the start of the first word
		const wordStart = i;

		// Find the end of the word
		while (i < len && WordUtils.isWordChar(line[i])) {
			i++;
		}

		const wordEnd = i;
		const word = line.substring(wordStart, wordEnd);

		if (word.length === 0) {
			return null;
		}

		return { word, start: wordStart, end: wordEnd };
	}

	/**
	 * Skip markdown syntax at the beginning of a line
	 * Returns the position after all markdown syntax
	 */
	private skipMarkdownSyntax(line: string, start: number): number {
		let i = start;
		const len = line.length;

		// Check for task lists first (before simple bullets): - [ ] or - [x]
		if (i < len && line[i] === '-') {
			const remaining = line.substring(i);
			const taskMatch = remaining.match(/^-\s+\[([ xX])\]\s*/);
			if (taskMatch) {
				return i + taskMatch[0].length;
			}
			
			// Check if it's a bullet (- followed by space) vs bold (_ or __)
			if (i + 1 < len && /\s/.test(line[i + 1])) {
				// It's a bullet
				i++;
				return i;
			}
			// Not a bullet or task, might be bold/italic, fall through
		}

		// Check for bullets: *, +
		// Need to distinguish * bullet from * or ** formatting
		if (i < len && (line[i] === '*' || line[i] === '+')) {
			// Check if it's a bullet (followed by space) or formatting
			if (i + 1 < len && /\s/.test(line[i + 1])) {
				// It's a bullet
				i++;
				return i;
			}
			// Not a bullet, might be bold/italic, fall through
		}

		// Skip numbered lists: 1., 2., etc.
		if (i < len && /\d/.test(line[i])) {
			while (i < len && /\d/.test(line[i])) {
				i++;
			}
			if (i < len && line[i] === '.') {
				i++;
				return i;
			}
			// Not a numbered list, reset
			i = start;
		}

		// Skip headings: #, ##, ###, etc.
		if (i < len && line[i] === '#') {
			while (i < len && line[i] === '#') {
				i++;
			}
			return i;
		}

		// Skip blockquotes: >
		if (i < len && line[i] === '>') {
			i++;
			// Check for callout syntax: [!type]
			while (i < len && /\s/.test(line[i])) {
				i++;
			}
			if (i < len && line[i] === '[' && i + 1 < len && line[i + 1] === '!') {
				// This is a callout, skip to after the ]
				while (i < len && line[i] !== ']') {
					i++;
				}
				if (i < len && line[i] === ']') {
					i++;
				}
			}
			return i;
		}

		// Skip bold/italic markers at the start: **, *, __, _
		if (i < len && (line[i] === '*' || line[i] === '_')) {
			const marker = line[i];
			// Check for double marker
			if (i + 1 < len && line[i + 1] === marker) {
				i += 2; // Skip **
			} else {
				i++; // Skip *
			}
			return i;
		}

		return i;
	}

	/**
	 * Count consecutive spaces at position
	 */
	private countSpaces(line: string, start: number): number {
		let count = 0;
		let i = start;
		while (i < line.length && line[i] === ' ') {
			count++;
			i++;
		}
		return count;
	}

	/**
	 * Check if we should skip capitalization for this word
	 */
	private shouldSkipCapitalization(line: string, wordInfo: { word: string; start: number; end: number }): boolean {
		return (
			this.isHorizontalRule(line) ||
			this.isTag(line, wordInfo) ||
			this.isUrl(line, wordInfo) ||
			this.isEmail(line, wordInfo) ||
			this.isMarkdownLink(line, wordInfo) ||
			this.isFilePath(line, wordInfo)
		);
	}

	/**
	 * Check if line is a horizontal rule (---, ***, ___)
	 */
	private isHorizontalRule(line: string): boolean {
		const trimmed = line.trim();
		return /^[-*_]{3,}$/.test(trimmed);
	}

	/**
	 * Check if word is part of a tag (#tag)
	 */
	private isTag(line: string, wordInfo: { word: string; start: number; end: number }): boolean {
		return wordInfo.start > 0 && line[wordInfo.start - 1] === '#';
	}

	/**
	 * Check if word is part of a URL
	 */
	private isUrl(line: string, wordInfo: { word: string; start: number; end: number }): boolean {
		const afterWord = line.substring(wordInfo.end);
		
		// URL scheme: http://, https://, ftp://, etc.
		if (afterWord.startsWith('://')) {
			return true;
		}
		
		// www. pattern
		if (wordInfo.word.toLowerCase() === 'www' && afterWord.startsWith('.')) {
			return true;
		}
		
		return false;
	}

	/**
	 * Check if word is part of an email address
	 */
	private isEmail(line: string, wordInfo: { word: string; start: number; end: number }): boolean {
		const afterWord = line.substring(wordInfo.end);
		return afterWord.startsWith('@') || afterWord.match(/^[\w.-]*@/) !== null;
	}

	/**
	 * Check if word is inside a markdown or Obsidian link
	 */
	private isMarkdownLink(line: string, wordInfo: { word: string; start: number; end: number }): boolean {
		const beforeWord = line.substring(0, wordInfo.start);
		const trimmedBefore = beforeWord.trim();
		
		return (
			trimmedBefore.endsWith('![[') ||  // Obsidian embed
			trimmedBefore.endsWith('[[') ||   // Obsidian wiki link
			trimmedBefore.endsWith('![') ||   // Markdown image
			trimmedBefore.endsWith('[')       // Markdown link
		);
	}

	/**
	 * Check if word is part of a file path
	 */
	private isFilePath(line: string, wordInfo: { word: string; start: number; end: number }): boolean {
		const afterWord = line.substring(wordInfo.end);
		
		// Unix/Linux absolute path: /path/to/file
		if (wordInfo.start > 0 && line[wordInfo.start - 1] === '/' && 
		    (wordInfo.start === 1 || /\s/.test(line[wordInfo.start - 2]))) {
			return true;
		}
		
		// Unix/Linux home directory: ~/path/to/file
		if (wordInfo.start > 1 && line.substring(wordInfo.start - 2, wordInfo.start) === '~/' &&
		    (wordInfo.start === 2 || /\s/.test(line[wordInfo.start - 3]))) {
			return true;
		}
		
		// Relative paths: ./path
		if (wordInfo.start > 1 && line.substring(wordInfo.start - 2, wordInfo.start) === './' &&
		    (wordInfo.start === 2 || /\s/.test(line[wordInfo.start - 3]))) {
			return true;
		}
		
		// Relative paths: ../path
		if (wordInfo.start > 2 && line.substring(wordInfo.start - 3, wordInfo.start) === '../' &&
		    (wordInfo.start === 3 || /\s/.test(line[wordInfo.start - 4]))) {
			return true;
		}
		
		// Windows paths: C:\path or C:/path
		if (wordInfo.word.length === 1 && /[a-zA-Z]/.test(wordInfo.word) && 
		    afterWord.match(/^:[/\\]/)) {
			return true;
		}
		
		// Windows UNC paths: \\server\share
		if (wordInfo.start > 1 && line.substring(wordInfo.start - 2, wordInfo.start) === '\\\\' &&
		    (wordInfo.start === 2 || /\s/.test(line[wordInfo.start - 3]))) {
			return true;
		}
		
		return false;
	}

	/**
	 * Capitalize the first letter of a word
	 */
	private capitalizeWord(word: string): string {
		if (word.length === 0) {
			return word;
		}
		return word.charAt(0).toUpperCase() + word.slice(1);
	}

	/**
	 * Apply capitalization to the editor
	 */
	applyCapitalization(editor: Editor, info: CapitalizationInfo): void {
		const from = { line: info.line, ch: info.wordStart };
		const to = { line: info.line, ch: info.wordEnd };
		
		// Save current cursor position
		const currentCursor = editor.getCursor();
		
		// Replace the word with capitalized version
		editor.replaceRange(info.capitalizedWord, from, to);
		
		// Restore cursor position
		// If cursor was within or at the replaced word, adjust it
		// Otherwise, keep cursor where it was (user may have typed ahead)
		if (currentCursor.line === info.line && currentCursor.ch <= info.wordEnd) {
			// Cursor was at or before the end of the word being capitalized
			const newCursorPos = {
				line: info.line,
				ch: info.wordStart + info.capitalizedWord.length
			};
			editor.setCursor(newCursorPos);
		} else {
			// Cursor was after the word, keep it there
			editor.setCursor(currentCursor);
		}
	}
}

/**
 * Information about where and how to capitalize
 */
export interface CapitalizationInfo {
	line: number;
	wordStart: number;
	wordEnd: number;
	currentWord: string;
	capitalizedWord: string;
}


