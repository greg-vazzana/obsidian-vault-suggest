# Autocomplete Plugin Architecture

## Overview

Phase 1 stubbed architecture for word completion in Obsidian. The plugin indexes words from markdown files and provides fuzzy-matched suggestions as users type.

## Architecture Layers

```
┌─────────────────────────────────────────┐
│         Main Plugin (main.ts)           │
│  - Service orchestration                │
│  - Settings management                  │
│  - Event handling                       │
└─────────────────────────────────────────┘
                    │
        ┌───────────┼───────────┐
        │           │           │
        ▼           ▼           ▼
┌──────────┐  ┌──────────┐  ┌──────────┐
│ Editor   │  │ Index    │  │  Word    │
│ Suggest  │  │ Manager  │  │Suggester │
└──────────┘  └──────────┘  └──────────┘
     │             │              │
     │             │              │
     └─────────────┴──────────────┘
                   │
                   ▼
          ┌────────────────┐
          │   Database     │
          │   Service      │
          │  (SQLite)      │
          └────────────────┘
                   │
                   ▼
          ┌────────────────┐
          │   Tokenizer    │
          └────────────────┘
```

## Core Components

### 1. DatabaseService (`src/database/DatabaseService.ts`)
**Responsibility**: SQLite database operations for word storage and retrieval

**Key Features**:
- sql.js-based (pure JS, no native dependencies)
- Stores words with frequency counts
- File metadata for cache invalidation
- Persistent storage in `.obsidian/plugins/autocomplete/`

**Schema**:
```sql
words (word, frequency, first_seen, last_seen)
file_metadata (file_path, last_modified, word_count)
index_metadata (key, value)
```

### 2. Tokenizer (`src/tokenizer/Tokenizer.ts`)
**Responsibility**: Extract and normalize words from text

**Tokenization Rules**:
- Contractions are one word: `don't`, `users'`
- Hyphens are one word: `non-urgent`, `end-of-line`
- Number ranges split: `2020-2023` → `2020`, `2023`
- Mixed alphanumeric kept: `COVID-19`, `3D`
- Unicode supported: `café`, `naïve`
- Minimum length: 2 characters

### 3. IndexManager (`src/indexer/IndexManager.ts`)
**Responsibility**: Vault scanning and incremental indexing

**Features**:
- Background indexing on plugin load
- Incremental updates on file changes
- Debounced queue for file modifications
- Progress tracking for re-indexing
- Cache invalidation based on file timestamps

**Update Strategy**:
- File created/modified → Queue for indexing (debounced 500ms)
- File deleted → Remove metadata
- Recently typed words → Immediate re-index of current file

### 4. WordSuggester (`src/suggester/WordSuggester.ts`)
**Responsibility**: Generate fuzzy-matched suggestions

**Architecture**:
- In-memory cache of top 50K words by frequency
- uFuzzy for fuzzy matching
- LRU query cache for repeated queries
- Fallback to database for uncached words

**Ranking Algorithm**:
```
score = (frequency * 0.7) + (fuzzy_score * 0.3)
```

### 5. WordCompletionSuggest (`src/editor/WordCompletionSuggest.ts`)
**Responsibility**: EditorSuggest implementation for UI

**Features**:
- Obsidian native EditorSuggest class
- Keyboard/mouse navigation built-in
- Triggers after N characters (default: 2)
- Replaces partial word with selection

## Data Flow

### Indexing Flow
```
Vault Files → IndexManager → Tokenizer → DatabaseService → SQLite
                                                              ↓
                                                    [Persisted to disk]
```

### Suggestion Flow
```
User Types → WordCompletionSuggest → WordSuggester → Cache (or DB)
                                                        ↓
                                          [uFuzzy matching]
                                                        ↓
                                          [Ranked suggestions]
                                                        ↓
                                          [Display in dropdown]
```

## Performance Targets

- **Indexing**: Background, non-blocking
- **Suggestion Latency**: < 50ms (in-memory cache)
- **Database Queries**: < 200ms (fallback)
- **Vault Size**: Handles 50-150MB vaults
- **Word Limit**: Top 50K words in memory

## Error Handling Strategy

All errors are handled gracefully:
- Database corruption → Disable autocomplete, notify user
- Disk space issues → Disable autocomplete, notify user
- Indexing failures → Log error, continue with partial index
- Missing permissions → Notify user, fallback to read-only

## Settings

- **Enable/Disable**: Toggle autocomplete
- **Min Trigger Length**: Characters before triggering (default: 2)
- **Max Suggestions**: Number of suggestions shown (default: 10)
- **Case Sensitive**: Match case (default: false)
- **Re-index Vault**: Manual re-index button with progress

## Storage

- **Database Location**: `.obsidian/plugins/autocomplete/autocomplete.db`
- **Travels with vault**: Yes (copies with vault)
- **Size**: 10-50MB for large vaults
- **Format**: SQLite binary

## Future Enhancements (Phase 2+)

- Context-aware suggestions (boost current file)
- Recently used words boost
- Stop words filtering
- Custom dictionaries
- Writing pattern analysis
- Multi-word suggestions
- Markdown formatting suggestions
- Cloud API integration (OpenAI, etc.)

## TODO: Implementation Tasks

All components are stubbed with:
- Interface definitions
- Method signatures
- TODO comments for implementation
- Error handling placeholders
- Logging statements

Ready for deep implementation when approved.

