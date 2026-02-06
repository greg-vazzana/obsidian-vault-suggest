/**
 * Utility functions for word-related operations
 */
export class WordUtils {
	/**
	 * Check if character is part of a word
	 * Includes letters (including unicode), numbers, apostrophes, and hyphens
	 */
	static isWordChar(char: string): boolean {
		return /[\p{L}\p{N}'-]/u.test(char);
	}

	/**
	 * Normalize word for storage (trim whitespace and convert to lowercase)
	 * Keep special characters and unicode
	 */
	static normalizeWord(word: string): string {
		return word.trim().toLowerCase();
	}
}

