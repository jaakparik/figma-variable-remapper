# Variables Remapper

A Figma plugin for remapping variables when copying components between files with different variable naming conventions.

## The Problem

When you copy components from one Figma file to another, the variable bindings often break because:
- The source file uses variables like `main/card/background`
- Your local file has variables named `card/background` or `base/background`
- Figma can't automatically reconnect these mismatched variable names

Manually rebinding dozens of variables is tedious and error-prone.

## The Solution

Variables Remapper scans your selected components, finds all bound variables, and helps you remap them to local variables - either automatically with smart matching or manually through a visual interface.

## Features

### Auto Mode
- **Smart matching** - Automatically matches variables using multiple strategies:
  - Exact name match (100% confidence)
  - Suffix match: `main/card` → `card` (90%)
  - Prefix match: `card` → `theme/card` (85%)
  - Last segment match: `colors/primary` → `brand/primary` (80%)
  - Fuzzy matching for similar names (50-70%)
- **Confidence scores** - See how confident the auto-match is
- **Quick unmap** - X button to remove any mapping you don't want
- **Dropdown override** - Change any auto-match with the dropdown

### Manual Mode
- **Split panel view** - Source variables on left, local variables on right
- **Search & filter** - Find variables quickly in large lists
- **Click to map** - Select source, then click target to create mapping
- **Visual indicators** - See which variables are already mapped

### Filters
- **Type filters** - Toggle Colors, Numbers, Strings, Booleans on/off
- **Collection filter** - Target a specific variable collection for matching
- **Combined filtering** - Only see and map what you need

### Collection Support
- **Collection display** - See which collection each variable belongs to
- **Target collection** - Choose a specific collection for auto-matching
- **Per-variable info** - Format: `CollectionName/VariableName`

## How to Use

1. **Select components** in Figma that have bound variables
2. **Run the plugin** from Plugins menu
3. **Choose target collection** (optional) - if you want to map to a specific collection
4. **Click "Scan Selection"** - finds all variable bindings
5. **Review mappings** - auto mode shows suggestions, adjust as needed
6. **Click "Apply Mappings"** - rebinds all variables

## Installation

### Development
```bash
cd variables-remapper
pnpm install
pnpm run build
```

### Import to Figma
1. In Figma: Plugins → Development → Import plugin from manifest
2. Select `variables-remapper/manifest.json`

## Build Commands

```bash
pnpm run build    # Production build
pnpm run dev      # Watch mode for development
pnpm run clean    # Remove dist folder
```

## Project Structure

```
variables-remapper/
├── manifest.json        # Figma plugin manifest
├── package.json         # Dependencies
├── tsconfig.json        # TypeScript config
├── scripts/
│   └── build.ts         # esbuild bundler
├── src/
│   ├── code.ts          # Plugin code (Figma sandbox)
│   ├── ui.ts            # UI logic
│   ├── ui.html          # UI template & styles
│   ├── types.ts         # TypeScript interfaces
│   ├── messages.ts      # Message protocol
│   └── utils/
│       ├── matching.ts  # Auto-matching algorithm
│       └── variable-walker.ts  # Node traversal
└── dist/                # Built output
    ├── code.js
    └── ui.html
```

## Technical Details

- **Language**: TypeScript
- **Bundler**: esbuild
- **Figma API**: Uses Variables API for reading/writing variable bindings
- **Architecture**: Two-part plugin (sandbox code + iframe UI)

## Supported Variable Types

- COLOR - Color variables
- FLOAT - Number variables
- STRING - Text variables
- BOOLEAN - Boolean variables

## Limitations

- Only works with local variables (not external library variables as targets)
- Cannot create new variables, only remap to existing ones
- Variable aliases with broken references show their original names
