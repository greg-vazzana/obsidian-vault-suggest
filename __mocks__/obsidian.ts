/**
 * Mock implementation of Obsidian API for testing
 */

export interface EditorPosition {
	line: number;
	ch: number;
}

export interface EditorSuggestTriggerInfo {
	start: EditorPosition;
	end: EditorPosition;
	query: string;
}

export interface EditorSuggestContext {
	query: string;
	editor: Editor;
	file: TFile | null;
	start: EditorPosition;
	end: EditorPosition;
}

export class App {
	vault: Vault;
	
	constructor() {
		this.vault = new Vault();
	}
}

export class Vault {
	adapter: any;
	
	constructor() {
		this.adapter = {};
	}
	
	getMarkdownFiles(): TFile[] {
		return [];
	}
	
	async read(file: TFile): Promise<string> {
		return '';
	}
	
	getAbstractFileByPath(path: string): TFile | null {
		return null;
	}
}

export class TFile {
	path: string;
	stat: { mtime: number; ctime: number; size: number };
	basename: string;
	extension: string;
	
	constructor(path?: string) {
		this.path = path || '';
		this.basename = (path || '').split('/').pop()?.replace(/\.md$/, '') || '';
		this.extension = 'md';
		this.stat = {
			mtime: Date.now(),
			ctime: Date.now(),
			size: 0
		};
	}
}

export class Notice {
	constructor(message: string | DocumentFragment) {
		// Mock implementation
	}
}

export class Plugin {
	app: App;
	manifest: any;
	
	constructor() {
		this.app = new App();
		this.manifest = {};
	}
	
	async loadData(): Promise<any> {
		return {};
	}
	
	async saveData(data: any): Promise<void> {
		// Mock implementation
	}
	
	addCommand(command: any): void {
		// Mock implementation
	}
	
	addSettingTab(tab: any): void {
		// Mock implementation
	}
	
	registerEvent(event: any): void {
		// Mock implementation
	}
	
	registerEditorSuggest(suggest: any): void {
		// Mock implementation
	}
}

export class PluginSettingTab {
	app: App;
	plugin: Plugin;
	containerEl: HTMLElement;
	
	constructor(app: App, plugin: Plugin) {
		this.app = app;
		this.plugin = plugin;
		this.containerEl = document.createElement('div');
	}
	
	display(): void {
		// Mock implementation
	}
	
	hide(): void {
		// Mock implementation
	}
}

export class Setting {
	settingEl: HTMLElement;
	
	constructor(containerEl: HTMLElement) {
		this.settingEl = document.createElement('div');
	}
	
	setName(name: string): this {
		return this;
	}
	
	setDesc(desc: string | DocumentFragment): this {
		return this;
	}
	
	addText(cb: (text: any) => any): this {
		return this;
	}
	
	addToggle(cb: (toggle: any) => any): this {
		return this;
	}
	
	addButton(cb: (button: any) => any): this {
		return this;
	}
}

export abstract class EditorSuggest<T> {
	app: App;
	context: EditorSuggestContext | null = null;
	scope: Scope;
	
	constructor(app: App) {
		this.app = app;
		this.scope = new Scope();
	}
	
	abstract onTrigger(cursor: EditorPosition, editor: Editor, file: TFile | null): EditorSuggestTriggerInfo | null;
	abstract getSuggestions(context: EditorSuggestContext): T[] | Promise<T[]>;
	abstract renderSuggestion(value: T, el: HTMLElement): void;
	abstract selectSuggestion(value: T, evt: MouseEvent | KeyboardEvent): void;
	
	close(): void {
		// Mock implementation
	}
}

export class Scope {
	keys: Array<{ modifiers: string[]; key: string; func: Function }> = [];
	
	register(modifiers: string[], key: string, func: Function): void {
		this.keys.push({ modifiers, key, func });
	}
	
	unregister(func: Function): void {
		this.keys = this.keys.filter(k => k.func !== func);
	}
}

export class Editor {
	private lines: string[] = [];
	private cursor: { line: number; ch: number } = { line: 0, ch: 0 };
	
	constructor(content = '') {
		this.lines = content.split('\n');
	}
	
	getLine(line: number): string {
		return this.lines[line] || '';
	}
	
	setLine(line: number, text: string): void {
		this.lines[line] = text;
	}
	
	getCursor(): { line: number; ch: number } {
		return { ...this.cursor };
	}
	
	setCursor(pos: { line: number; ch: number }): void {
		this.cursor = { ...pos };
	}
	
	replaceRange(
		replacement: string,
		from: { line: number; ch: number },
		to?: { line: number; ch: number }
	): void {
		if (!to) {
			to = from;
		}
		
		const line = this.lines[from.line];
		const before = line.substring(0, from.ch);
		const after = line.substring(to.ch);
		this.lines[from.line] = before + replacement + after;
	}
	
	getValue(): string {
		return this.lines.join('\n');
	}
	
	setValue(content: string): void {
		this.lines = content.split('\n');
	}
}

export class MarkdownView {
	// Mock implementation
}

