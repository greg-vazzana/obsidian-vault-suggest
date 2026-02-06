# Phase 1 Implementation Plan

## ✅ Completed: Architecture Stub

All core components have been stubbed out with proper interfaces, class structures, and TODO markers for implementation.

### Files Created

```
src/
├── database/
│   └── DatabaseService.ts      (SQLite wrapper, schema, CRUD operations)
├── tokenizer/
│   └── Tokenizer.ts            (Word extraction with specified rules)
├── indexer/
│   └── IndexManager.ts         (Vault scanning and cache management)
├── suggester/
│   └── WordSuggester.ts        (uFuzzy integration, caching, ranking)
└── editor/
    └── WordCompletionSuggest.ts (EditorSuggest implementation)
```

### Files Modified

- `main.ts` - Wired all services together, added commands, settings
- `package.json` - Added sql.js and @leeoniya/ufuzzy dependencies

### Documentation Created

- `ARCHITECTURE.md` - Complete system architecture overview
- `IMPLEMENTATION_PLAN.md` - This file

## 🔨 Next Steps: Deep Implementation

### Priority 1: Core Functionality

#### 1.1 DatabaseService Implementation
**File**: `src/database/DatabaseService.ts`

**Tasks**:
- [ ] Initialize sql.js library
- [ ] Load/create database file from vault adapter
- [ ] Implement `createSchema()` with all tables
- [ ] Implement CRUD operations for words table
- [ ] Implement file metadata operations
- [ ] Add proper transaction handling
- [ ] Implement `save()` to persist to disk

**Key Methods**:
- `initialize()` - Load sql.js, create/load DB
- `upsertWords()` - Batch insert with transactions
- `getTopWords()` - Query for cache loading
- `save()` - Export and write to disk

**Dependencies**: sql.js

---

#### 1.2 Tokenizer Implementation
**File**: `src/tokenizer/Tokenizer.ts`

**Tasks**:
- [ ] Build regex pattern for word extraction
- [ ] Handle contractions (apostrophes)
- [ ] Handle hyphens (but split number ranges)
- [ ] Handle unicode characters
- [ ] Implement `tokenize()` method
- [ ] Implement `tokenizeMarkdown()` to strip MD syntax
- [ ] Implement word frequency counting
- [ ] Add word validation (min length, not just numbers)

**Regex Pattern**:
```typescript
// Match: letters/numbers with apostrophes and hyphens
// But handle number ranges separately
const wordPattern = /\b[\p{L}\p{N}]+(?:['-][\p{L}\p{N}]+)*\b/gu;
const numberRange = /\b\d+\-\d+\b/g;
```

**Dependencies**: None

---

#### 1.3 IndexManager Implementation ✅
**File**: `src/indexer/IndexManager.ts`

**Tasks**:
- [x] Implement `indexVault()` to scan all MD files
- [x] Check file metadata for cache validation
- [x] Batch process files (150 at a time)
- [x] Implement progress tracking
- [x] Implement `indexFile()` for single file
- [x] Add debounced queue processing (500ms)
- [x] Handle file delete/rename events
- [x] Error handling for unreadable files

**File Processing**:
```typescript
1. Get all .md files using app.vault.getMarkdownFiles()
2. For each file:
   - Check metadata (lastModified)
   - If needs indexing: read content, tokenize, upsert words
   - Update file metadata
3. Report progress every 10 files
```

**Dependencies**: DatabaseService, Tokenizer

---

#### 1.4 WordSuggester Implementation ✅
**File**: `src/suggester/WordSuggester.ts`

**Tasks**:
- [x] Initialize uFuzzy with proper options
- [x] Implement WordCache loading from DB
- [x] Implement `getSuggestions()` with fuzzy search
- [x] Implement ranking algorithm (frequency + fuzzy score)
- [x] Add LRU query cache
- [x] Add database fallback for uncached words
- [x] Handle empty/short queries gracefully

**uFuzzy Configuration**:
```typescript
const fuzzy = new UFuzzy({
  intraMode: 1,     // Fuzzy matching within words
  intraIns: 1,      // Allow insertions
  intraSub: 1,      // Allow substitutions
  intraTrn: 1,      // Allow transpositions
  intraDel: 1,      // Allow deletions
});
```

**Dependencies**: DatabaseService, uFuzzy

---

#### 1.5 WordCompletionSuggest Implementation ✅
**File**: `src/editor/WordCompletionSuggest.ts`

**Tasks**:
- [x] Implement `onTrigger()` to detect partial words
- [x] Extract current word and boundaries
- [x] Check plugin enabled and min trigger length
- [x] Implement `getSuggestions()` to call WordSuggester
- [x] Implement `selectSuggestion()` to replace word
- [x] Handle cursor positioning after insertion
- [x] Add debouncing (100ms) to prevent excessive calls

**Word Extraction Logic**:
```typescript
1. Get line text up to cursor
2. Find last word boundary (space, punctuation, etc.)
3. Extract word from boundary to cursor
4. Return word + start/end positions
```

**Dependencies**: WordSuggester, Obsidian EditorSuggest

---

### Priority 2: Event Handling

#### 2.1 Vault Event Registration ✅
**File**: `main.ts` - `registerVaultEvents()`

**Tasks**:
- [x] Register `app.vault.on('create')` → queue for indexing
- [x] Register `app.vault.on('modify')` → queue for indexing
- [x] Register `app.vault.on('delete')` → remove from DB
- [x] Register `app.vault.on('rename')` → update DB path
- [x] Filter only .md files
- [x] Debounce modify events (500ms)

---

### Priority 3: Background Indexing

#### 3.1 Initial Index ✅
**File**: `main.ts` - `startBackgroundIndexing()`

**Tasks**:
- [x] Run indexVault() asynchronously after plugin load
- [x] Don't block plugin initialization
- [x] Show progress notification every 100 files
- [x] Reload WordSuggester cache after completion
- [x] Handle errors gracefully

---

### Priority 4: Testing

#### 4.1 Component Tests
- [ ] Test Tokenizer with various text patterns
- [ ] Test DatabaseService CRUD operations
- [ ] Test IndexManager with sample files
- [ ] Test WordSuggester ranking
- [ ] Test EditorSuggest triggering

#### 4.2 Integration Tests
- [ ] Test full flow: type → suggest → select
- [ ] Test with empty vault
- [ ] Test with large vault (150MB)
- [ ] Test file modifications during indexing
- [ ] Test database corruption recovery

---

## Implementation Order

**Recommended sequence**:

1. **Tokenizer** (no dependencies, easy to test)
2. **DatabaseService** (foundation for everything)
3. **IndexManager** (needs DB + Tokenizer)
4. **WordSuggester** (needs DB, can test with mock data)
5. **WordCompletionSuggest** (needs Suggester)
6. **Event Handling** (wire it all together)
7. **Testing & Polish**

## Estimated Effort

- **Tokenizer**: 2-3 hours
- **DatabaseService**: 4-5 hours
- **IndexManager**: 4-5 hours
- **WordSuggester**: 3-4 hours
- **WordCompletionSuggest**: 3-4 hours
- **Event Handling**: 2-3 hours
- **Testing & Debug**: 4-6 hours

**Total**: ~25-35 hours for Phase 1 complete implementation

## Build & Test

```bash
# Development build (watch mode)
npm run dev

# Production build
npm run build

# Test in Obsidian
# Copy dist/* to your vault's .obsidian/plugins/autocomplete/
```

## Success Criteria

Phase 1 is complete when:
- ✅ Plugin loads without errors
- ✅ Vault indexes in background
- ✅ Words appear as suggestions when typing
- ✅ Suggestions can be selected with keyboard/mouse
- ✅ File changes trigger re-indexing
- ✅ Database persists across restarts
- ✅ Re-index command works
- ✅ No performance degradation (<200ms latency)
- ✅ Handles 150MB vaults

## Known Limitations (Phase 1)

These are intentionally deferred to future phases:

- No context-aware suggestions (current file boost)
- No recently used words boost
- No stop words filtering
- No custom dictionaries
- No AI integration
- Single word suggestions only
- No multi-word phrases
- Case-insensitive only (setting exists but not used yet)

## Questions for Implementation

Before starting deep implementation, confirm:

1. **Database path**: Should it be in `.obsidian/plugins/autocomplete/` or plugin's data directory?
   - Current: `.obsidian/plugins/autocomplete/autocomplete.db`

2. **Progress indicators**: Status bar, notifications, or modal?
   - Current: Console + notifications

3. **Indexing on startup**: Block until complete or allow plugin to load first?
   - Current: Load plugin first, index in background

4. **Case handling**: Store all lowercase but show original case?
   - Needs decision

5. **Markdown elements**: Skip code blocks, frontmatter?
   - Needs decision

---

Ready for implementation! All architecture is in place. 🚀

