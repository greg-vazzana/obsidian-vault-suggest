# Auto-Capitalize First Word Feature

## Overview

Added automatic capitalization of the first word on a line with intelligent markdown syntax handling.

## Features

### Core Functionality
- Automatically capitalizes the first word on each line after a configurable delay (300ms)
- Respects markdown syntax and formatting
- Ignores content in code blocks and inline code
- Detects and skips pasted text
- Setting defaults to "on"

### Markdown Support

#### Supported Contexts (Will Capitalize)
1. **Plain text**: `hello world` → `Hello world`
2. **Bullet lists**: 
   - `- hello` → `- Hello`
   - `* hello` → `* Hello`
   - `+ hello` → `+ Hello`
3. **Numbered lists**: `1. hello` → `1. Hello`
4. **Task lists**: 
   - `- [ ] hello` → `- [ ] Hello`
   - `- [x] hello` → `- [x] Hello`
5. **Headings**: 
   - `# hello` → `# Hello`
   - `## hello` → `## Hello`
6. **Blockquotes**: `> hello` → `> Hello`
7. **Callouts**: 
   - `> [!note] important` → `> [!note] Important`
   - Continuation lines in callouts
8. **Bold/Italic text**:
   - `**hello**` → `**Hello**`
   - `*hello*` → `*Hello*`
   - `__hello__` → `__Hello__`
   - `_hello_` → `_Hello_`
9. **Nested markdown**: `- **hello**` → `- **Hello**`
10. **Indented lists**: `  - hello` → `  - Hello`

#### Ignored Contexts (Will NOT Capitalize)
1. **Code blocks**: Content between ``` fences
2. **Inline code**: Content between backticks
3. **Horizontal rules**: `---`, `***`, `___`
4. **Tables**: Any content starting with `|`
5. **Multiple spaces**: `- ··hello` (two or more spaces after markdown)
6. **Pasted text**: Any content pasted within 100ms window
7. **Already capitalized**: `Hello` stays `Hello`
8. **YAML front matter**: Content between `---` delimiters
9. **HTML comments**: Content within `<!-- -->`
10. **Wiki links**: Content within `[[  ]]`

## Implementation

### New Files
- `/src/editor/CapitalizationService.ts` - Core capitalization logic
- `/tests/editor/CapitalizationService.test.ts` - Comprehensive test suite (49 tests)

### Modified Files
- `/main.ts` - Added setting, service integration, and editor event listeners
- Settings interface now includes `autoCapitalizeFirstWord: boolean`

### Architecture

```
Editor Change Event (300ms debounced)
    ↓
CapitalizationService.shouldCapitalize()
    ↓
1. Check if enabled
2. Check for paste event (within 100ms)
3. Check if in code block/inline code (via ContextDetector)
4. Find first word on line (skip markdown syntax)
5. Check if already capitalized
6. Check for special contexts (tables, horizontal rules)
    ↓
CapitalizationService.applyCapitalization()
    ↓
Replace word with capitalized version
```

### Key Methods

#### `findFirstWord(line: string)`
- Skips leading whitespace
- Recursively skips markdown syntax (bullets, headings, bold, etc.)
- Handles multiple layers of markdown (e.g., `- **word**`)
- Returns word position and text

#### `skipMarkdownSyntax(line: string, start: number)`
- Detects and skips markdown elements
- Distinguishes between bullets and formatting markers
- Handles task lists, numbered lists, callouts, etc.

#### `shouldCapitalize(editor: Editor, cursor: EditorPosition)`
- Determines if capitalization should occur
- Returns capitalization info or null

#### `applyCapitalization(editor: Editor, info: CapitalizationInfo)`
- Replaces the word with its capitalized version
- Maintains cursor position

## Settings

### UI Location
Settings → VaultSuggest → General → Auto-Capitalize First Word

### Configuration
- **Name**: Auto-Capitalize First Word
- **Description**: Automatically capitalize the first word on a line (respects markdown syntax, ignores code blocks and pasted text)
- **Type**: Toggle
- **Default**: `true` (enabled)

## Edge Cases Handled

1. **Unicode characters**: `café` → `Café`
2. **Apostrophes**: `don't` → `Don't`
3. **Hyphens**: `well-known` → `Well-known`
4. **Single character**: `a` → `A`
5. **Empty lines**: No action
6. **Whitespace-only lines**: No action
7. **Cursor position**: Only capitalizes when cursor is within first word
8. **Multiple markdown layers**: Handles `> **hello**`, `1. **hello**`, etc.

## Performance

- **Debounced**: 300ms delay prevents excessive processing
- **Cached context detection**: Reuses ContextDetector's document structure cache
- **Efficient parsing**: Single pass through line to find first word
- **Paste detection**: 100ms window to prevent false positives

## Testing

49 comprehensive tests covering:
- Basic capitalization
- All markdown syntax types
- Code blocks and inline code
- Paste detection
- Edge cases
- Combinations of markdown elements
- Enable/disable functionality

All tests passing ✓

## Usage

1. Enable the setting (default: on)
2. Start typing on a new line
3. After 300ms of inactivity, first word will be capitalized
4. Works seamlessly with all markdown syntax

## Future Enhancements

Potential improvements:
- Configurable delay time
- Option to capitalize after sentence-ending punctuation
- Custom exclusion patterns
- Per-file or per-folder settings

