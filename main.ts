import { App, Notice, Plugin, PluginSettingTab, Setting, MarkdownView, TFile, Editor } from 'obsidian';
import { DatabaseService } from './src/database/DatabaseService';
import { Tokenizer } from './src/tokenizer/Tokenizer';
import { IndexManager } from './src/indexer/IndexManager';
import { WordSuggester } from './src/suggester/WordSuggester';
import { WordCompletionSuggest } from './src/editor/WordCompletionSuggest';
import { ContextDetector } from './src/context/ContextDetector';
import { CapitalizationService } from './src/editor/CapitalizationService';

interface AutocompletePluginSettings {
	enabled: boolean;
	minTriggerLength: number;
	maxSuggestions: number;
	caseSensitive: boolean;
	enableContextFiltering: boolean;
	autoCapitalizeFirstWord: boolean;
}

const DEFAULT_SETTINGS: AutocompletePluginSettings = {
	enabled: true,
	minTriggerLength: 2,
	maxSuggestions: 10,
	caseSensitive: false,
	enableContextFiltering: true,
	autoCapitalizeFirstWord: true
}

export default class AutocompletePlugin extends Plugin {
	settings: AutocompletePluginSettings;
	
	// Core services
	private dbService: DatabaseService | null = null;
	private tokenizer: Tokenizer | null = null;
	private indexManager: IndexManager | null = null;
	private wordSuggester: WordSuggester | null = null;
	private contextDetector: ContextDetector | null = null;
	private editorSuggest: WordCompletionSuggest | null = null;
	private capitalizationService: CapitalizationService | null = null;

	// State
	private isInitialized = false;
	private hasError = false;
	
	// Capitalization debouncing
	private capitalizationTimeout: ReturnType<typeof setTimeout> | null = null;
	private readonly CAPITALIZATION_DELAY = 300; // ms
	
	// Active file management (hybrid approach)
	private activeFilePath: string | null = null;
	private activeFileIndexTimeout: ReturnType<typeof setTimeout> | null = null;
	private readonly ACTIVE_FILE_INDEX_DELAY = 3000; // 3 seconds

	async onload() {
		await this.loadSettings();

		try {
			await this.initializeServices();
		} catch (error) {
			console.error('Failed to initialize autocomplete services:', error);
			this.hasError = true;
			const msg = error instanceof Error ? error.message : String(error);
			new Notice(`VaultSuggest failed to initialize: ${msg}`, 10000);
			return;
		}

		// Add settings tab
		this.addSettingTab(new AutocompleteSettingTab(this.app, this));

		// Add commands
		this.addCommand({
			id: 'toggle-autocomplete',
			name: 'Toggle Autocomplete',
			callback: () => {
				this.settings.enabled = !this.settings.enabled;
				this.saveSettings();
				new Notice(`Autocomplete ${this.settings.enabled ? 'enabled' : 'disabled'}`);
			}
		});

		this.addCommand({
			id: 'reindex-vault',
			name: 'Re-index Vault',
			callback: async () => {
				await this.reindexVault();
			}
		});

		// Register vault event listeners
		this.registerVaultEvents();

		// Register editor event listeners for capitalization
		this.registerEditorEventListeners();

		console.log('Autocomplete plugin loaded');
	}

	/**
	 * Initialize all services
	 */
	private async initializeServices(): Promise<void> {
		// TODO: Get plugin data path
		const dbPath = `${this.manifest.dir || ''}/autocomplete.db`;
		
		// Initialize database service
		this.dbService = new DatabaseService(this.app, dbPath, this.manifest.dir || '');
		await this.dbService.initialize();

		// Initialize tokenizer
		this.tokenizer = new Tokenizer(2);

		// Initialize index manager
		this.indexManager = new IndexManager(this.app, this.dbService, this.tokenizer);

		// Initialize word suggester
		this.wordSuggester = new WordSuggester(this.dbService);
		await this.wordSuggester.initialize();

		// Set callback to reload cache when files are re-indexed
		this.indexManager.setQueueProcessedCallback(async () => {
			if (this.wordSuggester) {
				console.log('Reloading word suggester cache after file modification...');
				await this.wordSuggester.reloadCache();
			}
		});

		// Initialize context detector
		this.contextDetector = new ContextDetector();
		this.contextDetector.setEnabled(this.settings.enableContextFiltering);

		// Initialize capitalization service
		this.capitalizationService = new CapitalizationService(this.contextDetector);
		this.capitalizationService.setEnabled(this.settings.autoCapitalizeFirstWord);

		// Initialize editor suggest
		this.editorSuggest = new WordCompletionSuggest(this, this.wordSuggester, this.contextDetector);
		this.editorSuggest.setMinTriggerLength(this.settings.minTriggerLength);
		this.registerEditorSuggest(this.editorSuggest);

		this.isInitialized = true;

		// Start background indexing
		this.startBackgroundIndexing();
	}

	/**
	 * Handle progress notifications with throttling
	 * Returns the updated lastNotificationAt value
	 */
	private notifyProgress(
		current: number,
		total: number,
		lastNotificationAt: number,
		interval: number,
		prefix: string = 'Indexing'
	): number {
		console.log(`${prefix}: ${current}/${total} files`);
		
		if (current - lastNotificationAt >= interval) {
			new Notice(`${prefix}: ${current}/${total} files processed`);
			return current;
		}
		
		return lastNotificationAt;
	}

	/**
	 * Start background indexing of vault
	 * Runs asynchronously without blocking plugin initialization
	 */
	private async startBackgroundIndexing(): Promise<void> {
		if (!this.indexManager) return;

		console.log('Starting background vault indexing...');
		
		// Run indexing asynchronously without blocking
		setTimeout(async () => {
			try {
				let lastNotificationAt = 0;
				const notificationInterval = 100;
				
				await this.indexManager!.indexVault((progress) => {
					lastNotificationAt = this.notifyProgress(
						progress.current,
						progress.total,
						lastNotificationAt,
						notificationInterval,
						'Indexing vault'
					);
				});
				
				// Reload suggester cache after indexing completes
				if (this.wordSuggester) {
					console.log('Reloading word suggester cache...');
					await this.wordSuggester.reloadCache();
				}
				
				const message = 'Vault indexing complete';
				console.log(message);
				new Notice(message);
			} catch (error) {
				console.error('Background indexing failed:', error);
				new Notice('Vault indexing failed. Check console for details.');
			}
		}, 0);
	}

	/**
	 * Check if file is a markdown file
	 */
	private isMarkdownFile(file: { path: string }): boolean {
		return file.path.endsWith('.md');
	}

	/**
	 * Register vault event listeners for incremental updates
	 */
	private registerVaultEvents(): void {
		if (!this.indexManager) {
			console.warn('Cannot register vault events: IndexManager not initialized');
			return;
		}

		// Register create event - queue new files for indexing
		this.registerEvent(
			this.app.vault.on('create', (file) => {
				if (this.isMarkdownFile(file)) {
					console.log(`Vault event: File created - ${file.path}`);
					this.indexManager?.queueFileForIndexing(file.path);
				}
			})
		);

		// Register modify event - queue modified files for re-indexing
		// Excludes active file (handled separately by editor-change event)
		this.registerEvent(
			this.app.vault.on('modify', (file) => {
				if (this.isMarkdownFile(file)) {
					// Skip if it's the actively edited file
					if (file.path === this.activeFilePath) {
						console.log(`Vault event: Skipping active file - ${file.path}`);
						return;
					}
					
					console.log(`Vault event: File modified - ${file.path}`);
					this.indexManager?.queueFileForIndexing(file.path);
				}
			})
		);

		// Register delete event - remove file from database
		this.registerEvent(
			this.app.vault.on('delete', (file) => {
				if (this.isMarkdownFile(file)) {
					console.log(`Vault event: File deleted - ${file.path}`);
					this.indexManager?.handleFileDeleted(file.path);
				}
			})
		);

		// Register rename event - update file path in database
		this.registerEvent(
			this.app.vault.on('rename', (file, oldPath) => {
				if (this.isMarkdownFile(file)) {
					console.log(`Vault event: File renamed - ${oldPath} -> ${file.path}`);
					this.indexManager?.handleFileRenamed(oldPath, file.path);
				}
			})
		);

		console.log('Registered vault event listeners (create, modify, delete, rename)');
	}

	/**
	 * Safely clear a timeout and return null
	 */
	private clearTimeoutSafely(timeout: NodeJS.Timeout | null): null {
		if (timeout) {
			clearTimeout(timeout);
		}
		return null;
	}

	/**
	 * Load words from active file into in-memory cache for immediate suggestions
	 */
	private loadActiveFileWords(file: TFile, editor: Editor): void {
		if (!this.wordSuggester || !this.tokenizer) {
			return;
		}

		const content = editor.getValue();
		const result = this.tokenizer.tokenizeMarkdown(content);
		this.wordSuggester.setActiveFileWords(file.path, result.wordFrequency);
	}

	/**
	 * Register editor event listeners for auto-capitalization and active file tracking
	 */
	private registerEditorEventListeners(): void {
		if (!this.capitalizationService) {
			console.warn('Cannot register editor events: CapitalizationService not initialized');
			return;
		}

		// Register change event for auto-capitalization AND active file word extraction
		this.registerEvent(
			this.app.workspace.on('editor-change', (editor, view) => {
				// Handle active file word extraction for immediate suggestions
				const file = view.file;
				if (file) {
					this.loadActiveFileWords(file, editor);
					
					// Debounce database indexing (3 seconds after last change)
					this.activeFileIndexTimeout = this.clearTimeoutSafely(this.activeFileIndexTimeout);
					
					this.activeFileIndexTimeout = setTimeout(() => {
						if (file.path) {
							console.log(`Indexing active file after pause: ${file.path}`);
							this.indexManager?.queueFileForIndexing(file.path);
						}
					}, this.ACTIVE_FILE_INDEX_DELAY);
				}
				
				// Handle auto-capitalization
				if (!this.settings.autoCapitalizeFirstWord || !this.capitalizationService) {
					return;
				}

				// Clear any existing timeout
				this.capitalizationTimeout = this.clearTimeoutSafely(this.capitalizationTimeout);

				// Set new timeout for debounced capitalization
				this.capitalizationTimeout = setTimeout(() => {
					const cursor = editor.getCursor();
					const capitalizeInfo = this.capitalizationService!.shouldCapitalize(editor, cursor);
					
					if (capitalizeInfo) {
						this.capitalizationService!.applyCapitalization(editor, capitalizeInfo);
					}
				}, this.CAPITALIZATION_DELAY);
			})
		);

		// Register paste event to mark pastes
		this.registerEvent(
			this.app.workspace.on('editor-paste', (evt, editor, view) => {
				if (this.capitalizationService) {
					this.capitalizationService.markPaste();
				}
			})
		);
		
		// Register active leaf change for file switching
		this.registerEvent(
			this.app.workspace.on('active-leaf-change', (leaf) => {
				this.handleActiveFileChange();
			})
		);

		console.log('Registered editor event listeners (change, paste, active-leaf-change)');
	}
	
	/**
	 * Handle active file changes (switching between files)
	 */
	private handleActiveFileChange(): void {
		const previousFilePath = this.activeFilePath;
		const newFile = this.app.workspace.getActiveFile();
		
		// Index previous file immediately when switching away
		if (previousFilePath && this.indexManager) {
			console.log(`Indexing previous active file: ${previousFilePath}`);
			this.indexManager.queueFileForIndexing(previousFilePath);
			
			// Clear the debounce timeout
			this.activeFileIndexTimeout = this.clearTimeoutSafely(this.activeFileIndexTimeout);
		}
		
		// Update active file path
		this.activeFilePath = newFile?.path || null;
		
		// Load new active file words into memory
		if (newFile) {
			const view = this.app.workspace.getActiveViewOfType(MarkdownView);
			if (view && view.editor) {
				this.loadActiveFileWords(newFile, view.editor);
				console.log(`Loaded active file words for: ${newFile.path}`);
			}
		} else {
			// No active file, clear active file words
			this.wordSuggester?.clearActiveFileWords();
		}
	}

	/**
	 * Re-index entire vault (user-triggered)
	 */
	async reindexVault(): Promise<void> {
		if (!this.indexManager || !this.wordSuggester) {
			new Notice('Autocomplete services not initialized');
			return;
		}

		if (this.indexManager.isCurrentlyIndexing()) {
			new Notice('Indexing already in progress');
			return;
		}

		new Notice('Starting vault re-index...');

		try {
			let lastNotificationAt = 0;
			const notificationInterval = 100;
			
			await this.indexManager.clearAndReindex((progress) => {
				lastNotificationAt = this.notifyProgress(
					progress.current,
					progress.total,
					lastNotificationAt,
					notificationInterval,
					'Re-indexing'
				);
			});

			await this.wordSuggester.reloadCache();
			new Notice('Vault re-index complete');
		} catch (error) {
			console.error('Re-index failed:', error);
			new Notice('Re-index failed. Check console for details.');
		}
	}

	async onunload() {
		// Clean up timeouts
		this.capitalizationTimeout = this.clearTimeoutSafely(this.capitalizationTimeout);
		this.activeFileIndexTimeout = this.clearTimeoutSafely(this.activeFileIndexTimeout);
		
		// Index active file one last time before unloading
		if (this.activeFilePath && this.indexManager) {
			console.log(`Final indexing of active file: ${this.activeFilePath}`);
			this.indexManager.queueFileForIndexing(this.activeFilePath);
		}

		// Clean up IndexManager (process pending queue)
		if (this.indexManager) {
			await this.indexManager.cleanup();
		}

		// Clean up context detector cache
		if (this.contextDetector) {
			this.contextDetector.clearCache();
		}

		// Clean up database service
		if (this.dbService) {
			await this.dbService.close();
		}

		console.log('Autocomplete plugin unloaded');
	}

	async loadSettings() {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
	}

	async saveSettings() {
		await this.saveData(this.settings);
		
		// Update editor suggest with new settings
		if (this.editorSuggest) {
			this.editorSuggest.setMinTriggerLength(this.settings.minTriggerLength);
		}

		// Update context detector with new settings
		if (this.contextDetector) {
			this.contextDetector.setEnabled(this.settings.enableContextFiltering);
		}

		// Update capitalization service with new settings
		if (this.capitalizationService) {
			this.capitalizationService.setEnabled(this.settings.autoCapitalizeFirstWord);
		}
	}

	/**
	 * Check if plugin is ready to provide suggestions
	 */
	isReady(): boolean {
		return this.isInitialized && !this.hasError && this.settings.enabled;
	}
}

class AutocompleteSettingTab extends PluginSettingTab {
	plugin: AutocompletePlugin;

	constructor(app: App, plugin: AutocompletePlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;

		containerEl.empty();

		containerEl.createEl('h2', { text: 'Autocomplete Plugin Settings' });

		// General Settings
		containerEl.createEl('h3', { text: 'General' });

		new Setting(containerEl)
			.setName('Enable Autocomplete')
			.setDesc('Enable or disable autocomplete functionality')
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings.enabled)
				.onChange(async (value) => {
					this.plugin.settings.enabled = value;
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('Minimum Characters to Trigger')
			.setDesc('Minimum number of characters before showing suggestions')
			.addText(text => text
				.setPlaceholder('2')
				.setValue(String(this.plugin.settings.minTriggerLength))
				.onChange(async (value) => {
					const numValue = parseInt(value);
					if (!isNaN(numValue) && numValue > 0) {
						this.plugin.settings.minTriggerLength = numValue;
						await this.plugin.saveSettings();
					}
				}));

		new Setting(containerEl)
			.setName('Max Suggestions')
			.setDesc('Maximum number of suggestions to display')
			.addText(text => text
				.setPlaceholder('10')
				.setValue(String(this.plugin.settings.maxSuggestions))
				.onChange(async (value) => {
					const numValue = parseInt(value);
					if (!isNaN(numValue) && numValue > 0) {
						this.plugin.settings.maxSuggestions = numValue;
						await this.plugin.saveSettings();
					}
				}));

		new Setting(containerEl)
			.setName('Case Sensitive')
			.setDesc('Enable case-sensitive matching for suggestions')
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings.caseSensitive)
				.onChange(async (value) => {
					this.plugin.settings.caseSensitive = value;
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('Context Filtering')
			.setDesc('Enable context-aware filtering to skip autocomplete in front matter, code blocks, inline code, wiki links, and HTML comments')
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings.enableContextFiltering)
				.onChange(async (value) => {
					this.plugin.settings.enableContextFiltering = value;
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('Auto-Capitalize First Word')
			.setDesc('Automatically capitalize the first word on a line (respects markdown syntax, ignores code blocks and pasted text)')
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings.autoCapitalizeFirstWord)
				.onChange(async (value) => {
					this.plugin.settings.autoCapitalizeFirstWord = value;
					await this.plugin.saveSettings();
				}));

		// Indexing Settings
		containerEl.createEl('h3', { text: 'Indexing' });

		new Setting(containerEl)
			.setName('Re-index Vault')
			.setDesc('Clear and rebuild the word index from all vault files')
			.addButton(button => button
				.setButtonText('Re-index Now')
				.setCta()
				.onClick(async () => {
					button.setDisabled(true);
					button.setButtonText('Indexing...');
					
					try {
						await this.plugin.reindexVault();
					} finally {
						button.setDisabled(false);
						button.setButtonText('Re-index Now');
					}
				}));

		// Info section
		containerEl.createEl('h3', { text: 'Information' });
		
		const infoDiv = containerEl.createDiv();
		infoDiv.createEl('p', { 
			text: 'Words are indexed from all markdown files in your vault and stored locally. ' +
				  'The index updates automatically as you create and modify files.' 
		});
		infoDiv.createEl('p', { 
			text: 'Suggestions are based on word frequency and fuzzy matching.' 
		});
	}
}

