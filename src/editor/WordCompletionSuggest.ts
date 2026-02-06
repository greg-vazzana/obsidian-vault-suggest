import { Editor, EditorPosition, EditorSuggest, EditorSuggestContext, EditorSuggestTriggerInfo, TFile } from 'obsidian';
import AutocompletePlugin from '../../main';
import { WordSuggester, Suggestion } from '../suggester/WordSuggester';
import { ContextDetector } from '../context/ContextDetector';
import { WordUtils } from '../utils/WordUtils';

/**
 * EditorSuggest implementation for word completion
 * Handles UI, keyboard/mouse navigation, and suggestion display
 */
export class WordCompletionSuggest extends EditorSuggest<Suggestion> {
	private plugin: AutocompletePlugin;
	private suggester: WordSuggester;
	private contextDetector: ContextDetector;
	private minTriggerLength = 2;

	constructor(plugin: AutocompletePlugin, suggester: WordSuggester, contextDetector: ContextDetector) {
		super(plugin.app);
		this.plugin = plugin;
		this.suggester = suggester;
		this.contextDetector = contextDetector;
		this.setupKeyboardNavigation();
	}

	/**
	 * Setup custom keyboard navigation (Tab/Shift+Tab)
	 */
	private setupKeyboardNavigation(): void {
		// Register Tab key for forward navigation
		this.scope.register([], 'Tab', (evt: KeyboardEvent) => {
			// @ts-ignore - accessing internal suggestions property
			const suggestions = (this as any).suggestions;
			
			if (suggestions && suggestions.values && suggestions.values.length > 0) {
				// Tab - go to next suggestion
				const newIndex = (suggestions.selectedItem + 1) % suggestions.values.length;
				suggestions.setSelectedItem(newIndex, evt);
				return false; // Prevent default tab behavior
			}
			return true; // Allow default if no suggestions
		});

		// Register Shift+Tab for backward navigation
		this.scope.register(['Shift'], 'Tab', (evt: KeyboardEvent) => {
			// @ts-ignore - accessing internal suggestions property
			const suggestions = (this as any).suggestions;
			
			if (suggestions && suggestions.values && suggestions.values.length > 0) {
				// Shift+Tab - go to previous suggestion
				const currentIndex = suggestions.selectedItem;
				const newIndex = currentIndex <= 0 
					? suggestions.values.length - 1 
					: currentIndex - 1;
				suggestions.setSelectedItem(newIndex, evt);
				return false; // Prevent default behavior
			}
			return true; // Allow default if no suggestions
		});
	}

	/**
	 * Determine when to trigger suggestions
	 * Returns the context with the partial word being typed
	 */
	onTrigger(cursor: EditorPosition, editor: Editor, file: TFile): EditorSuggestTriggerInfo | null {
		// Check if plugin is ready
		if (!this.plugin.isReady()) {
			return null;
		}

		// Check if autocomplete should be disabled in current context
		if (this.contextDetector.shouldDisableAutocomplete(editor, cursor)) {
			return null;
		}
		
		// Get current word being typed
		const wordInfo = this.getCurrentWord(editor, cursor);
		
		if (!wordInfo) {
			return null;
		}
		
		// Check minimum trigger length
		if (wordInfo.word.length < this.minTriggerLength) {
			return null;
		}
		
		// Return trigger info
		return {
			start: wordInfo.start,
			end: wordInfo.end,
			query: wordInfo.word
		};
	}

	/**
	 * Get suggestions for the current context
	 */
	async getSuggestions(context: EditorSuggestContext): Promise<Suggestion[]> {
		try {
			const query = context.query;
			
			if (!query || query.length < this.minTriggerLength) {
				return [];
			}
			
			// Get max suggestions from plugin settings
			const maxSuggestions = this.plugin.settings.maxSuggestions;
			
			// Call suggester
			const suggestions = await this.suggester.getSuggestions(query, maxSuggestions);
			
			// Filter out the exact query match (case-insensitive)
			const queryLower = query.toLowerCase();
			return suggestions.filter(s => s.word.toLowerCase() !== queryLower);
			
		} catch (error) {
			console.error('WordCompletionSuggest: Error getting suggestions:', error);
			return [];
		}
	}

	/**
	 * Render each suggestion in the dropdown
	 */
	renderSuggestion(suggestion: Suggestion, el: HTMLElement): void {
		el.empty();
		el.addClass('autocomplete-suggestion');
		
		// Add lightning icon for fuzzy matches
		if (suggestion.matchType === 'fuzzy') {
			const icon = el.createSpan({ cls: 'autocomplete-fuzzy-icon' });
			icon.setText('⚡');
		}
		
		// Add the word text
		const textSpan = el.createSpan({ cls: 'autocomplete-word' });
		textSpan.setText(suggestion.word);
	}

	/**
	 * Handle suggestion selection
	 * Replace the partial word with the selected suggestion
	 */
	selectSuggestion(suggestion: Suggestion, evt: MouseEvent | KeyboardEvent): void {
		if (!this.context) {
			return;
		}
		
		const editor = this.context.editor;
		
		// Replace the partial word with the full suggestion
		editor.replaceRange(
			suggestion.word,
			this.context.start,
			this.context.end
		);
		
		// Position cursor after the inserted word
		const newCursorPos = {
			line: this.context.start.line,
			ch: this.context.start.ch + suggestion.word.length
		};
		editor.setCursor(newCursorPos);
	}

	/**
	 * Extract the current word being typed from editor
	 */
	private getCurrentWord(editor: Editor, cursor: EditorPosition): { word: string; start: EditorPosition; end: EditorPosition } | null {
		// Get current line text
		const line = editor.getLine(cursor.line);
		const cursorCh = cursor.ch;
		
		// Find word start (go backwards from cursor)
		let wordStart = cursorCh;
		while (wordStart > 0 && WordUtils.isWordChar(line[wordStart - 1])) {
			wordStart--;
		}
		
		// Find word end (go forwards from cursor)
		let wordEnd = cursorCh;
		while (wordEnd < line.length && WordUtils.isWordChar(line[wordEnd])) {
			wordEnd++;
		}
		
		// Extract the word
		const word = line.substring(wordStart, wordEnd);
		
		// Validate word
		if (!word || word.length === 0) {
			return null;
		}
		
		// Return word info
		return {
			word,
			start: { line: cursor.line, ch: wordStart },
			end: { line: cursor.line, ch: wordEnd }
		};
	}

	/**
	 * Update minimum trigger length setting
	 */
	setMinTriggerLength(length: number): void {
		this.minTriggerLength = length;
	}
}

