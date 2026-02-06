import { Editor, EditorPosition } from 'obsidian';

/**
 * Represents a range in the document
 */
interface Range {
	startLine: number;
	endLine: number;
}

/**
 * Cached document structure for context detection
 */
interface DocumentStructure {
	contentHash: string;
	frontMatterRange: Range | null;
	codeBlockRanges: Range[];
}

/**
 * Service to detect editor contexts where autocomplete should be disabled
 * Caches document structure for performance
 */
export class ContextDetector {
	private cache: Map<string, DocumentStructure> = new Map();
	private enabled: boolean = true;

	/**
	 * Set whether context filtering is enabled
	 */
	setEnabled(enabled: boolean): void {
		this.enabled = enabled;
	}

	/**
	 * Check if autocomplete should be disabled at the current cursor position
	 */
	shouldDisableAutocomplete(editor: Editor, cursor: EditorPosition): boolean {
		// If context filtering is disabled, never block autocomplete
		if (!this.enabled) {
			return false;
		}

		// Check various contexts
		return (
			this.isInFrontMatter(editor, cursor) ||
			this.isInCodeBlock(editor, cursor) ||
			this.isInInlineCode(editor, cursor) ||
			this.isInWikiLink(editor, cursor) ||
			this.isInHtmlComment(editor, cursor) ||
			this.isInTag(editor, cursor)
		);
	}

	/**
	 * Check if cursor position is within a line range
	 */
	private isPositionInLineRange(line: number, range: Range): boolean {
		return line >= range.startLine && line <= range.endLine;
	}

	/**
	 * Check if cursor position is within a character range on a line
	 */
	private isPositionInCharRange(ch: number, range: { start: number; end: number }): boolean {
		return ch >= range.start && ch <= range.end;
	}

	/**
	 * Check if cursor is in YAML front matter
	 */
	private isInFrontMatter(editor: Editor, cursor: EditorPosition): boolean {
		const structure = this.getDocumentStructure(editor);
		
		if (!structure.frontMatterRange) {
			return false;
		}

		return this.isPositionInLineRange(cursor.line, structure.frontMatterRange);
	}

	/**
	 * Check if cursor is in a fenced code block
	 */
	private isInCodeBlock(editor: Editor, cursor: EditorPosition): boolean {
		const structure = this.getDocumentStructure(editor);

		for (const range of structure.codeBlockRanges) {
			if (this.isPositionInLineRange(cursor.line, range)) {
				return true;
			}
		}

		return false;
	}

	/**
	 * Check if cursor is within inline code (backticks)
	 */
	private isInInlineCode(editor: Editor, cursor: EditorPosition): boolean {
		const line = editor.getLine(cursor.line);
		const ch = cursor.ch;

		// Find all backtick positions in the line
		const backticks: number[] = [];
		for (let i = 0; i < line.length; i++) {
			if (line[i] === '`') {
				backticks.push(i);
			}
		}

		// Check if cursor is within any backtick pair
		// Backticks must be paired: odd index = opening, even index = closing
		for (let i = 0; i < backticks.length - 1; i += 2) {
			const openPos = backticks[i];
			const closePos = backticks[i + 1];

			// Check if cursor is between (or on) the backticks
			if (this.isPositionInCharRange(ch, { start: openPos, end: closePos })) {
				return true;
			}
		}

		return false;
	}

	/**
	 * Check if cursor is within a wiki link [[...]]
	 */
	private isInWikiLink(editor: Editor, cursor: EditorPosition): boolean {
		const line = editor.getLine(cursor.line);
		const ch = cursor.ch;

		// Find all [[ and ]] positions
		const wikiLinkRanges: { start: number; end: number }[] = [];
		
		for (let i = 0; i < line.length - 1; i++) {
			if (line[i] === '[' && line[i + 1] === '[') {
				// Found opening [[
				const start = i;
				
				// Look for closing ]]
				for (let j = i + 2; j < line.length - 1; j++) {
					if (line[j] === ']' && line[j + 1] === ']') {
						const end = j + 1; // Include the second ]
						wikiLinkRanges.push({ start, end });
						i = j + 1; // Skip past this link
						break;
					}
				}
			}
		}

		// Check if cursor is within any wiki link
		for (const range of wikiLinkRanges) {
			if (this.isPositionInCharRange(ch, range)) {
				return true;
			}
		}

		return false;
	}

	/**
	 * Check if cursor is within an HTML comment <!-- ... -->
	 */
	private isInHtmlComment(editor: Editor, cursor: EditorPosition): boolean {
		const line = editor.getLine(cursor.line);
		const ch = cursor.ch;

		// Find all <!-- and --> positions
		const commentRanges: { start: number; end: number }[] = [];
		
		for (let i = 0; i < line.length - 3; i++) {
			if (line.substring(i, i + 4) === '<!--') {
				// Found opening <!--
				const start = i;
				
				// Look for closing -->
				for (let j = i + 4; j < line.length - 2; j++) {
					if (line.substring(j, j + 3) === '-->') {
						const end = j + 2; // Include the last >
						commentRanges.push({ start, end });
						i = j + 2; // Skip past this comment
						break;
					}
				}
			}
		}

		// Check if cursor is within any HTML comment
		for (const range of commentRanges) {
			if (this.isPositionInCharRange(ch, range)) {
				return true;
			}
		}

		return false;
	}

	/**
	 * Check if cursor is within a tag (starting with #)
	 * Tags can contain letters, numbers, hyphens, underscores, and forward slashes
	 */
	private isInTag(editor: Editor, cursor: EditorPosition): boolean {
		const line = editor.getLine(cursor.line);
		const ch = cursor.ch;

		// Find all # positions that start tags
		// A tag starts with # followed immediately by a valid tag character (no space)
		// Headings have # at the start of the line (after whitespace) followed by a space
		for (let i = 0; i < line.length && i <= ch; i++) {
			if (line[i] === '#') {
				// Check if this is a heading: # at start of line (after whitespace) followed by space
				const beforeHash = line.substring(0, i).trim();
				const isAtLineStart = beforeHash.length === 0;
				
				// Check what follows the #
				if (i + 1 >= line.length) {
					// # at end of line - could be tag if not at line start
					if (ch === i + 1 && !isAtLineStart) {
						return true;
					}
					continue;
				}
				
				const nextChar = line[i + 1];
				const isFollowedBySpace = /\s/.test(nextChar);
				const isFollowedByTagChar = /[\p{L}\p{N}\-_/]/u.test(nextChar);
				
				// Check if cursor is right after the # (at position i + 1)
				// This handles the case where user just typed # and hasn't typed tag characters yet
				if (ch === i + 1) {
					// If at line start, it's likely a heading - skip
					if (isAtLineStart) {
						continue;
					}
					// If followed by space, it's not a tag - skip
					if (isFollowedBySpace) {
						continue;
					}
					// Otherwise, cursor is after # in a tag context
					// User might be about to type the tag name
					return true;
				}
				
				// If it's at line start and followed by space, it's a heading - skip
				if (isAtLineStart && isFollowedBySpace) {
					continue;
				}
				
				// If followed by space (and not at line start), it's not a tag - skip
				if (isFollowedBySpace) {
					continue;
				}
				
				// Check if cursor is within an existing tag
				if (ch > i + 1 && isFollowedByTagChar) {
					const tagStart = i;
					let tagEnd = i + 1; // Start after the #
					
					// Find the end of the tag (valid tag characters: letters, numbers, hyphens, underscores, forward slashes)
					while (tagEnd < line.length && /[\p{L}\p{N}\-_/]/u.test(line[tagEnd])) {
						tagEnd++;
					}
					
					// Check if cursor is within this tag (after # and at or before tag end)
					if (ch > tagStart && ch <= tagEnd) {
						return true;
					}
				}
			}
		}

		return false;
	}

	/**
	 * Get or build cached document structure
	 */
	private getDocumentStructure(editor: Editor): DocumentStructure {
		// Generate content hash for cache validation
		const content = editor.getValue();
		const contentHash = this.hashString(content);

		// Try to get from cache
		// Note: In Obsidian, we can't easily get a unique file identifier from Editor alone
		// So we use content hash as the cache key (not ideal but works for detection)
		const cacheKey = contentHash;

		const cached = this.cache.get(cacheKey);
		if (cached && cached.contentHash === contentHash) {
			return cached;
		}

		// Parse document structure
		const structure: DocumentStructure = {
			contentHash,
			frontMatterRange: this.parseFrontMatter(editor),
			codeBlockRanges: this.parseCodeBlocks(editor)
		};

		// Cache it (limit cache size to prevent memory issues)
		if (this.cache.size > 50) {
			// Remove oldest entries (simple FIFO)
			const firstKey = this.cache.keys().next().value;
			this.cache.delete(firstKey);
		}
		this.cache.set(cacheKey, structure);

		return structure;
	}

	/**
	 * Parse front matter range from document
	 */
	private parseFrontMatter(editor: Editor): Range | null {
		const lineCount = editor.lineCount();
		
		// Front matter must start at line 0 (after optional blank lines)
		let firstNonEmptyLine = 0;
		while (firstNonEmptyLine < lineCount) {
			const line = editor.getLine(firstNonEmptyLine).trim();
			if (line.length > 0) {
				break;
			}
			firstNonEmptyLine++;
		}

		// Check if first non-empty line is ---
		if (firstNonEmptyLine >= lineCount) {
			return null;
		}

		const firstLine = editor.getLine(firstNonEmptyLine).trim();
		if (firstLine !== '---') {
			return null;
		}

		// Look for closing ---
		for (let i = firstNonEmptyLine + 1; i < lineCount; i++) {
			const line = editor.getLine(i).trim();
			if (line === '---') {
				// Found closing delimiter
				return {
					startLine: firstNonEmptyLine,
					endLine: i
				};
			}
		}

		// No closing delimiter found
		return null;
	}

	/**
	 * Parse code block ranges from document
	 */
	private parseCodeBlocks(editor: Editor): Range[] {
		const ranges: Range[] = [];
		const lineCount = editor.lineCount();
		let i = 0;

		while (i < lineCount) {
			const line = editor.getLine(i);
			
			// Check for opening fence (``` or ~~~)
			const trimmed = line.trim();
			if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
				const fenceType = trimmed.startsWith('```') ? '```' : '~~~';
				const startLine = i;

				// Look for closing fence
				for (let j = i + 1; j < lineCount; j++) {
					const closeLine = editor.getLine(j).trim();
					if (closeLine.startsWith(fenceType)) {
						// Found closing fence
						ranges.push({
							startLine,
							endLine: j
						});
						i = j; // Continue after this block
						break;
					}
				}
			}

			i++;
		}

		return ranges;
	}

	/**
	 * Simple string hash function for content comparison
	 */
	private hashString(str: string): string {
		let hash = 0;
		for (let i = 0; i < str.length; i++) {
			const char = str.charCodeAt(i);
			hash = ((hash << 5) - hash) + char;
			hash = hash & hash; // Convert to 32-bit integer
		}
		return hash.toString(36);
	}

	/**
	 * Clear cache (useful when settings change or for cleanup)
	 */
	clearCache(): void {
		this.cache.clear();
	}

	/**
	 * Invalidate cache for specific content (when document changes)
	 */
	invalidateCache(contentHash: string): void {
		this.cache.delete(contentHash);
	}
}

