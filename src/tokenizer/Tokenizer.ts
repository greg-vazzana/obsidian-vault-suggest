import { WordUtils } from '../utils/WordUtils';

/**
 * Interface for tokenization results
 */
export interface TokenizationResult {
	words: string[];
	wordFrequency: Map<string, number>;
}

/**
 * Service responsible for extracting and tokenizing words from text
 * Handles contractions, hyphens, and special characters according to spec
 */
export class Tokenizer {
	private minWordLength: number;
	private wordPattern: RegExp;
	private numberRangePattern: RegExp;

	constructor(minWordLength = 2) {
		this.minWordLength = minWordLength;
		
		// Pattern matches: letters/numbers with apostrophes and hyphens
		// Examples: don't, COVID-19, end-of-line, café, user123, users'
		// Allows trailing apostrophe for possessives
		this.wordPattern = /[\p{L}\p{N}]+(?:['-][\p{L}\p{N}]+)*'?/gu;
		
		// Pattern to detect number ranges (e.g., 2020-2023)
		// These should be split into separate numbers
		this.numberRangePattern = /\b(\d+)-(\d+)\b/g;
	}

	/**
	 * Extract all words from text
	 * Rules:
	 * - Contractions are one word (don't, isn't, users')
	 * - Hyphens are one word (non-urgent, end-of-line)
	 * - Number ranges are split (2020-2023 → 2020, 2023)
	 * - Mixed alphanumeric are one word (COVID-19, 3D, user123)
	 * - Special characters are kept (café, naïve)
	 */
	tokenize(text: string): TokenizationResult {
		const words: string[] = [];
		const wordFrequency = new Map<string, number>();
		
		// First, handle number ranges - replace them with space-separated numbers
		// This allows the main pattern to extract them as separate tokens
		const textWithSplitRanges = text.replace(
			this.numberRangePattern, 
			(match, start, end) => `${start} ${end}`
		);
		
		// Extract all word tokens using the main pattern
		const matches = textWithSplitRanges.matchAll(this.wordPattern);
		
		for (const match of matches) {
			const token = match[0];
			
			// Validate the token
			if (!this.isValidWord(token)) {
				continue;
			}
			
			// Add to results
			words.push(token);
			
			// Update frequency count
			const count = wordFrequency.get(token) || 0;
			wordFrequency.set(token, count + 1);
		}
		
		return { words, wordFrequency };
	}

	/**
	 * Extract words from markdown, handling special markdown syntax
	 */
	tokenizeMarkdown(markdown: string): TokenizationResult {
		let cleaned = markdown;
		
		// Remove frontmatter (YAML between --- markers at the start)
		cleaned = cleaned.replace(/^---\n[\s\S]*?\n---\n/m, '');
		
		// Remove code blocks (fenced with ``` or ~~~)
		cleaned = cleaned.replace(/```[\s\S]*?```/g, '');
		cleaned = cleaned.replace(/~~~[\s\S]*?~~~/g, '');
		
		// Remove inline code (backticks)
		cleaned = cleaned.replace(/`[^`]+`/g, '');
		
		// Remove images FIRST (before processing links): ![alt](url)
		cleaned = cleaned.replace(/!\[([^\]]*)\]\([^)]+\)/g, '');
		
		// Extract text from wikilinks: [[link|display]] or [[link]]
		// Keep the display text or link text
		cleaned = cleaned.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (match, link, display) => {
			return display || link;
		});
		
		// Extract text from markdown links: [text](url)
		// Keep only the text part
		cleaned = cleaned.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
		
		// Remove markdown formatting but keep the text
		// Bold/italic: **text** or __text__ or *text* or _text_
		cleaned = cleaned.replace(/(\*\*|__)(.*?)\1/g, '$2');
		cleaned = cleaned.replace(/(\*|_)(.*?)\1/g, '$2');
		
		// Remove strikethrough: ~~text~~
		cleaned = cleaned.replace(/~~(.*?)~~/g, '$1');
		
		// Remove highlight: ==text==
		cleaned = cleaned.replace(/==(.*?)==/g, '$1');
		
		// Remove HTML tags
		cleaned = cleaned.replace(/<[^>]+>/g, '');
		
		// Remove blockquotes (> at start of line)
		cleaned = cleaned.replace(/^>\s*/gm, '');
		
		// Remove headers (# at start of line)
		cleaned = cleaned.replace(/^#{1,6}\s+/gm, '');
		
		// Remove horizontal rules
		cleaned = cleaned.replace(/^[-*_]{3,}\s*$/gm, '');
		
		// Remove list markers (-, *, +, numbers with .)
		cleaned = cleaned.replace(/^[\s]*[-*+]\s+/gm, '');
		cleaned = cleaned.replace(/^[\s]*\d+\.\s+/gm, '');
		
		// Remove task list markers
		cleaned = cleaned.replace(/^[\s]*[-*+]\s+\[[ xX]\]\s+/gm, '');
		
		// Now tokenize the cleaned text
		return this.tokenize(cleaned);
	}

	/**
	 * Normalize word for storage (lowercase, etc.)
	 * @deprecated Use WordUtils.normalizeWord() instead
	 */
	normalizeWord(word: string): string {
		return WordUtils.normalizeWord(word);
	}

	/**
	 * Check if a token is a valid word
	 * - Must meet minimum length requirement
	 * - Must contain at least one letter (not just numbers or punctuation)
	 */
	private isValidWord(token: string): boolean {
		// Check minimum length
		if (token.length < this.minWordLength) {
			return false;
		}
		
		// Must contain at least one letter (not just numbers)
		// Using Unicode letter category
		const hasLetter = /\p{L}/u.test(token);
		if (!hasLetter) {
			return false;
		}
		
		// Filter out common edge cases
		// Token shouldn't be just apostrophes or hyphens
		const contentOnly = token.replace(/['-]/g, '');
		if (contentOnly.length === 0) {
			return false;
		}
		
		return true;
	}

	/**
	 * Get statistics about tokenization
	 */
	getStats(result: TokenizationResult): {
		totalWords: number;
		uniqueWords: number;
		avgFrequency: number;
	} {
		const totalWords = result.words.length;
		const uniqueWords = result.wordFrequency.size;
		const avgFrequency = uniqueWords > 0 ? totalWords / uniqueWords : 0;
		
		return {
			totalWords,
			uniqueWords,
			avgFrequency: Math.round(avgFrequency * 100) / 100
		};
	}
}

