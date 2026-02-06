# Hybrid Active File Management Implementation

## Overview

Implemented per-file word frequency tracking with hybrid active file management to solve the frequency inflation problem while providing immediate suggestions for actively edited files.

## Key Features

### 1. Per-File Frequency Tracking (Schema v2)

**Problem Solved**: Re-indexing files no longer inflates word frequencies

**Implementation**:
- New `file_words` table stores per-file word frequencies
- `words` table now only stores metadata (display word, timestamps)
- Global frequencies computed via SQL aggregation (`SUM(frequency) GROUP BY word`)
- Atomic file re-indexing: old entries deleted, new ones inserted in single transaction

**Benefits**:
- ✅ Idempotent re-indexing (no frequency inflation)
- ✅ Accurate file deletion (removes file's contribution)
- ✅ Per-file analytics foundation for future features

### 2. Hybrid Active File Management

**Problem Solved**: Immediate suggestions for new words while reducing database writes

**Implementation**:

#### In-Memory Active File Cache
- `WordSuggester` maintains in-memory map of active file words
- Updated on **every keystroke** via `editor-change` event
- Merged with database cache during suggestion search
- Active file words available **immediately** in suggestions

#### Debounced Database Indexing
- Active file indexed to database after **3 seconds** of inactivity
- Timer resets on each keystroke
- When switching files, previous file indexed **immediately**

#### Vault Event Optimization
- `vault.on('modify')` event **skips** active file
- Only handles background file changes (non-active files)
- Prevents duplicate indexing of active file

**Benefits**:
- ✅ Instant suggestions for newly typed words
- ✅ Reduced database writes (3s debounce vs every keystroke)
- ✅ Better performance for heavy editing sessions

## Architecture Changes

### DatabaseService Changes

**New Methods**:
```typescript
upsertFileWords(filePath: string, words: Map<string, number>, timestamp: number): Promise<void>
deleteFileWords(filePath: string): Promise<void>
getFileWords(filePath: string): Promise<Map<string, number>>
```

**Modified Methods**:
```typescript
getWord(word: string): Promise<WordData | null>
  // Now aggregates frequency from file_words table

getTopWords(limit: number): Promise<WordData[]>
  // Now uses LEFT JOIN and SUM aggregation
```

**Schema**:
```sql
-- New table (single source of truth for frequencies)
CREATE TABLE file_words (
    file_path TEXT NOT NULL,
    word TEXT NOT NULL,
    frequency INTEGER NOT NULL,
    PRIMARY KEY (file_path, word)
);

-- Updated table (frequency removed, now computed)
CREATE TABLE words (
    word TEXT PRIMARY KEY,
    display_word TEXT NOT NULL,
    first_seen INTEGER NOT NULL,
    last_seen INTEGER NOT NULL
);
```

### IndexManager Changes

**Updated `indexFile()`**:
- Now calls `upsertFileWords()` instead of `upsertWords()`
- Atomic replacement of file's word contributions

**Updated `handleFileDeleted()`**:
- Now calls `deleteFileWords()` to remove contributions
- Previously kept words (Phase 1 behavior)

### WordSuggester Changes

**New Properties**:
```typescript
private activeFilePath: string | null
private activeFileWords: Map<string, number>
```

**New Methods**:
```typescript
setActiveFileWords(filePath: string, words: Map<string, number>): void
clearActiveFileWords(): void
getActiveFilePath(): string | null
```

**Updated `searchInCache()`**:
- Merges active file words with cached database words
- Active file frequency takes precedence if higher
- Seamless integration with existing fuzzy search

### Main Plugin Changes

**New State**:
```typescript
private activeFilePath: string | null
private activeFileIndexTimeout: NodeJS.Timeout | null
private readonly ACTIVE_FILE_INDEX_DELAY = 3000 // 3 seconds
```

**Updated `registerEditorEventListeners()`**:
- `editor-change` now extracts words and updates in-memory cache
- Debounces database indexing (3s)
- Added `active-leaf-change` handler for file switching

**Updated `registerVaultEvents()`**:
- `modify` event now skips active file

**New Method**:
```typescript
handleActiveFileChange(): void
  // Indexes previous file, loads new file words to memory
```

## Usage Examples

### Example 1: User Types New Word

1. User types "supercalifragilistic" in active file
2. **Immediately**: Word tokenized and added to in-memory cache
3. **Immediately**: Word available in autocomplete suggestions
4. **After 3s pause**: Word indexed to database
5. **On file switch**: Word indexed to database (if not already)

### Example 2: File Re-indexing

1. User modifies `file.md` multiple times
2. Each edit triggers in-memory update (instant suggestions)
3. After 3s of no changes, file indexed to database
4. Database operation: `DELETE FROM file_words WHERE file_path='file.md'` then `INSERT INTO file_words ...`
5. Result: Frequency remains accurate, no inflation

### Example 3: File Deletion

1. User deletes `old-file.md`
2. `handleFileDeleted()` called
3. `DELETE FROM file_words WHERE file_path='old-file.md'`
4. `DELETE FROM file_metadata WHERE file_path='old-file.md'`
5. Result: File's word contributions removed from global frequency

## Testing

### DatabaseService Tests
- 10 new tests for per-file operations
- Tests for atomic replacement, aggregation, deletion
- Tests for multiple files with shared words

### IndexManager Tests
- 8 new tests for re-indexing scenarios
- Tests for frequency non-inflation
- Tests for atomic word replacement
- Tests for file deletion handling

## Migration Notes

**Schema Version**: Bumped from `'1'` to `'2'`

**No Backwards Compatibility**: Old databases need re-indexing
- Users will need to delete existing `.obsidian/autocomplete.db`
- Fresh index will be built on first load

## Performance Considerations

### Active File Word Extraction
- **Runs on every keystroke**
- Tokenizes full document each time
- For very large files (>10,000 words), may introduce latency
- **Future optimization**: Incremental tokenization

### Database Writes
- **Reduced from**: Every 500ms (per file modify event)
- **Reduced to**: Every 3s of inactivity + on file switch
- **Reduction**: ~83% fewer database writes during active editing

### Memory Usage
- Active file words stored in-memory (~1-5KB per typical file)
- Minimal overhead (single Map structure)
- Cleared when switching files

## Future Enhancements

1. **Per-file context**: Suggest words from related files
2. **Frequency decay**: Reduce frequency of unused words over time
3. **Incremental tokenization**: Only re-tokenize changed portions
4. **Configurable delays**: Make 3s debounce user-configurable
5. **Multi-pane support**: Track multiple active files simultaneously

## Configuration

Currently fixed at 3-second debounce. To modify:

```typescript
// In main.ts
private readonly ACTIVE_FILE_INDEX_DELAY = 3000; // Change to desired ms
```

## Summary

This implementation provides:
- ✅ **Accurate frequencies**: No inflation on re-indexing
- ✅ **Immediate suggestions**: New words available instantly
- ✅ **Better performance**: Fewer database writes
- ✅ **Clean architecture**: Clear separation of concerns
- ✅ **Maintainable code**: Well-tested, follows SOLID principles
- ✅ **Foundation for future**: Per-file tracking enables advanced features

The hybrid approach balances responsiveness (in-memory) with persistence (database), providing the best of both worlds.


