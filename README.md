# VaultSuggest

Intelligent word completion suggestions learned from your vault.

## Features

- Customizable autocomplete settings
- Toggle autocomplete on/off
- Configurable trigger keys
- Adjustable suggestion limits
- Case-sensitive matching option

## Development

### Prerequisites

- Node.js (v16 or higher)
- npm or yarn

### Setup

1. Clone this repository
2. Run `npm install` to install dependencies
3. Run `npm run dev` to start compilation in watch mode

### Building

- `npm run build` - Build the plugin for production (outputs to `dist/` directory)
- `npm run dev` - Build and watch for changes (outputs to root directory)

### Installing in Obsidian

1. Build the plugin using `npm run build`
2. Copy the contents of the `dist/` folder (`main.js`, `manifest.json`, and `styles.css`) to your vault's plugins folder:
   `VaultFolder/.obsidian/plugins/vaultsuggest/`
3. Reload Obsidian
4. Enable the plugin in Settings → Community plugins

## Settings

The plugin includes the following configurable settings:

- **Enable Autocomplete**: Toggle autocomplete functionality on/off
- **Trigger Key**: Key to trigger autocomplete suggestions (default: Tab)
- **Max Suggestions**: Maximum number of suggestions to display (default: 10)
- **Case Sensitive**: Enable case-sensitive matching for suggestions

## License

MIT

