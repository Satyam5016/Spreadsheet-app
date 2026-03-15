# SpreadsheetApp: Internship Evaluation

A modern, high-performance web application built with React and Vite for creating and managing spreadsheets. This project extends a foundational grid engine with production-level features such as column sorting, data filtering, clipboard integration (copy/paste), and state persistence.

---

## 1. Project Overview

SpreadsheetApp is a robust grid application that manages an internal spreadsheet engine, successfully decoupling the view (React) from the business logic layer (vanilla JS core). 

- **View Layer (`src/App.jsx`)**: Renders a dynamic HTML table, manages UI formats (`cellStyles`), handles formatting toggles, dropdown menus, and captures direct user inputs.
- **Engine Layer (`src/engine/core.js`)**: A cyclic-aware, dependency-tracking spreadsheet engine parsing mathematical formulas (using a custom parser and shunting-yard algorithm), tracking cell relationships via a directed graph, and maintaining undo/redo history.

## 2. Features Implemented

As part of this evaluation, the following features have been integrated into the existing engine without rewriting the core architecture:
- **Column Sorting**: Alphabetical and numerical sorting of computed formulas and static values in Ascending, Descending, and Original sorting modes.
- **Column Filtering**: Custom CSS dropdown checklists for individually filtering row visibility by matched unique column values.
- **Clipboard Integration**: Multi-cell, multi-row bulk paste functionality capturing Tab-Separated Values (TSV) from external spreadsheets (Excel/Google Sheets) and persisting them accurately.
- **Local Storage Persistence**: Optimised 500ms debounced auto-saving of static data, dynamic cell styles, and filtering configs, hydrating them smoothly into engine memory on load.

## 3. Column Sorting and Filtering Design

The primary design goal for sorting and filtering was to manipulate the **view** of the rows without mutating the physical cell coordinates in memory. This ensures that referencing formulas (e.g., `=A1+B1`) do not break when rows are visually rearranged.

- **`rowOrder` & `hiddenRows` State**: The application engine tracks an array of original indices (`rowOrder`) and a `Set` of filtered out indices (`hiddenRows`).
- **`getVisibleRows()` Abstraction**: The React View maps iteratively over `getVisibleRows()` to output the `<tbody />`, entirely decoupling logical rows from physical table placements.
- **Computed Value Targeting**: `sortColumn()` fetches the active `computed` value natively from the dependency resolution cache, checking formats intelligently (putting strings after numbers) before arranging.

## 4. Clipboard Copy-Paste Implementation

The grid natively intercepts system clipboards seamlessly:
- **Event Forwarding**: Global `onCopy` and `onPaste` DOM events dynamically capture combinations when the spreadsheet is in active focus, bypassing gracefully if the user is typing internally into an active cell `<input>`.
- **Parsing TSVs**: `e.clipboardData` parses inbound text blocks, cleanly mapping internal tabs (`\t`) and external newlines (`\n`) into standard multi-dimensional matrices.
- **Undo/Redo Batching (Ctrl+Z)**: A newly implemented `setCellMatrix` engine API protects the system's `MAX_UNDO_HISTORY`. Rather than generating 50 discrete undo events for a 5x10 paste grid, it isolates the grid injection natively, capturing a single pre-paste snapshot making full-block reversions a single keystroke.

## 5. Local Storage Persistence

The spreadsheet autonomously guarantees against runtime accidental closures natively.
- **Debounced Save Function**: A React `useEffect` acts as a reactive listener tracking modifications inside `version` cycles, UI `cellStyles`, and Active configs. Using `setTimeout`, it batches rapidly sequenced actions enforcing a strict 500ms debounce interval, serialising purely the target data configurations into `localStorage`.
- **Zero-Friction Hydration**: When instantiated on-load, if a `spreadsheet_state` JSON string exists, it bypasses standard creation and executes an `engine.load()` rebuild phase safely parsing formulas and graphing node dependencies without crashing.
- **Volatile Undo**: Explicitly avoids serialising the active session undo/redo trees based on standard implementation expectations.

## 6. Edge Cases Handled

Throughout implementation, strict safeties were enforced:
- **Sorting Type Safety**: Empty/blank cell insertions are intentionally trapped and bubbled cleanly to the bottom in both ascend and descend evaluations preventing mixed `null` pointer crashes.
- **Large Dataset OOB Pasting**: Matrices copied directly out of excel boundaries safely drop if they stretch outside `MAX_COLS` dynamically.
- **Corruption Fail-Safes**: JSON data extracted out of `localStorage` wraps inside defensive `try...catch` blocks enforcing a hard reset safely if local memory formats are invalid or legacy shaped structurally.

## 7. Future Improvements

To scale this application towards a multi-tenant production system, some architectural upgrades are inherently recommended:
1. **Row / Column Virtualization**: As `rows` scaling increases into the ten-thousands, DOM inflation will negatively strain React reconciler timelines. Adhering to row virtualization with bounded render ceilings (only rendering visible rows) guarantees 60fps scrolling permanently.
2. **Multiple Range Selections**: Integrating custom bounding constraints intercepting `onMouseDown` to allow `[startRow, endRow, startCol, endCol]` selection highlighting logic to replace the generic `selectedCell` tuple tracker natively.
3. **Fill Handle Incrementation**: Adding dynamic "drag-to-fill" formula scaling capabilities parsing `[A1]` to `[A2]` mathematically across row drag instances akin to traditional office implementations.

---

### Local Development Instructions

#### Prerequisites
- Node.js (v18+)

#### Setup
```bash
# 1. Clone & Install
git clone https://github.com/tauhidst07/spreadhsheet.git
cd SpreadsheetApp
npm install

# 2. Run Locally
npm run dev
# Project runs securely on http://localhost:5173
```
