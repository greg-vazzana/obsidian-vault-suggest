# Testing

This project uses [Vitest](https://vitest.dev/) for unit testing.

## Running Tests

```bash
# Run all tests once
npm test

# Run tests in watch mode (auto-rerun on changes)
npm run test:watch

# Run tests with UI
npm run test:ui

# Run tests with coverage report
npm run test:coverage
```

## Test Structure

Tests are organized in the `tests/` directory, mirroring the `src/` structure:

```
tests/
├── tokenizer/
│   └── Tokenizer.test.ts
├── indexer/
│   └── IndexManager.test.ts
├── suggester/
│   └── WordSuggester.test.ts
├── editor/
│   └── WordCompletionSuggest.test.ts
└── README.md

src/
├── tokenizer/
│   └── Tokenizer.ts
├── indexer/
│   └── IndexManager.ts
├── suggester/
│   └── WordSuggester.ts
├── editor/
│   └── WordCompletionSuggest.ts
└── ...
```

## Test Coverage

Current test coverage:

- **Tokenizer**: ✅ 44 tests covering all methods and edge cases
  - Word extraction (contractions, hyphens, unicode)
  - Markdown stripping (code, links, formatting)
  - Word validation and frequency counting
  - Edge cases (empty strings, very long words, mixed content)

- **IndexManager**: ✅ 30 tests covering all indexing operations
  - Vault indexing (full and incremental)
  - File indexing with error handling
  - Queue management and debouncing
  - File lifecycle events (create, modify, delete, rename)
  - Cache validation and batch processing

- **WordSuggester**: ✅ 38 tests covering fuzzy matching and caching
  - Initialization and cache loading
  - Fuzzy matching with UFuzzy
  - Ranking by frequency and fuzzy score
  - Query caching and cache management
  - Edge cases and error handling

- **WordCompletionSuggest**: ✅ 42 tests covering editor integration
  - Trigger detection and word extraction
  - Suggestion fetching and filtering
  - Suggestion selection and text replacement
  - Word boundary detection (unicode, punctuation, markdown)
  - Integration scenarios and edge cases

## Writing Tests

When adding new features:

1. Create a `.test.ts` file in the `tests/` directory matching the source structure
   - Source: `src/database/DatabaseService.ts`
   - Test: `tests/database/DatabaseService.test.ts`

2. Import test utilities from `vitest`:
   ```typescript
   import { describe, it, expect, beforeEach } from 'vitest';
   ```

3. Import the class/module from source (use relative paths from tests directory):
   ```typescript
   import { MyClass } from '../../src/mymodule/MyClass';
   ```

4. Group related tests using `describe()` blocks
5. Write focused tests with `it()` or `test()`
6. Use `expect()` assertions to validate behavior

### Example

```typescript
import { describe, it, expect, beforeEach } from 'vitest';
import { MyClass } from '../../src/mymodule/MyClass';

describe('MyClass', () => {
  let instance: MyClass;

  beforeEach(() => {
    instance = new MyClass();
  });

  describe('myMethod()', () => {
    it('should handle normal input', () => {
      const result = instance.myMethod('input');
      expect(result).toBe('expected');
    });

    it('should handle edge cases', () => {
      expect(instance.myMethod('')).toBe('');
      expect(instance.myMethod(null)).toBe(null);
    });
  });
});
```

## Test Philosophy

- **Comprehensive**: Cover happy paths, edge cases, and error conditions
- **Isolated**: Each test should be independent
- **Fast**: Tests should run quickly (< 100ms per test)
- **Maintainable**: Tests should be clear and easy to update
- **Deterministic**: Tests should produce the same result every time

## CI Integration

Tests should be run:
- Before committing code
- In CI/CD pipeline (GitHub Actions, etc.)
- Before releases

## Test Coverage Summary

Phase 1 Core Components - All tests complete! 🎉

- [x] Tokenizer tests (word extraction, markdown stripping) - ✅ 44 tests
- [x] IndexManager tests (vault scanning, file tracking) - ✅ 30 tests
- [x] WordSuggester tests (fuzzy matching, ranking) - ✅ 38 tests
- [x] WordCompletionSuggest tests (UI integration) - ✅ 42 tests

**Total: 154 tests, all passing**

## Future Test Additions

For Phase 2 and beyond:

- [ ] DatabaseService tests (CRUD operations, transactions)
- [ ] Integration tests (end-to-end flows)
- [ ] Performance tests (large vault handling)
- [ ] Event handling tests (vault events)

