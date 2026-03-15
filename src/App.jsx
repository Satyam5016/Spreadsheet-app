import { useState, useRef, useCallback, useMemo, useEffect } from 'react'
import './App.css'
import { createEngine } from './engine/core.js'

const TOTAL_ROWS = 50
const TOTAL_COLS = 50

export default function App() {
  const [engine] = useState(() => createEngine(TOTAL_ROWS, TOTAL_COLS))
  const [version, setVersion] = useState(0)
  const [selectedCell, setSelectedCell] = useState(null)
  const [selectedRange, setSelectedRange] = useState(null) // { start: {r, c}, end: {r, c} }
  const [isDragging, setIsDragging] = useState(false)
  const [editingCell, setEditingCell] = useState(null)
  const [editValue, setEditValue] = useState('')

  const [cellStyles, setCellStyles] = useState({})
  const cellInputRef = useRef(null)

  const [sortConfig, setSortConfig] = useState(null)
  const [columnFilters, setColumnFilters] = useState({})
  const [activeFilterCol, setActiveFilterCol] = useState(null)
  const [filterValues, setFilterValues] = useState([])

  const forceRerender = useCallback(() => setVersion(v => v + 1), [])

  useEffect(() => {
    const saved = localStorage.getItem('spreadsheet_state')
    if (saved) {
      try {
        const data = JSON.parse(saved)
        if (data.engineData) {
          engine.load(data.engineData)
          setCellStyles(data.cellStyles || {})
          setSortConfig(data.sortConfig || null)
          if (data.sortConfig) {
            engine.sortColumn(data.sortConfig.col, data.sortConfig.type)
          }
          if (data.columnFilters) {
            const filters = {}
            for (const [k, v] of Object.entries(data.columnFilters)) {
              filters[k] = new Set(v)
            }
            setColumnFilters(filters)
            engine.applyFilters(filters)
          }
        }
      } catch (e) {
        console.error('Failed to load spreadsheet state', e)
      }
    }
    forceRerender()
  }, [engine, forceRerender])

  useEffect(() => {
    const handler = setTimeout(() => {
      try {
        const serializableFilters = {}
        for (const [k, v] of Object.entries(columnFilters)) {
          serializableFilters[k] = Array.from(v)
        }
        const state = {
          engineData: engine.serialize(),
          cellStyles,
          sortConfig,
          columnFilters: serializableFilters
        }
        localStorage.setItem('spreadsheet_state', JSON.stringify(state))
      } catch (e) {
        console.error('Failed to save to localStorage', e)
      }
    }, 500)
    return () => clearTimeout(handler)
  }, [version, cellStyles, engine, sortConfig, columnFilters])

  // ────── Global Mouse Up for Dragging ──────
  useEffect(() => {
    const handleMouseUp = () => setIsDragging(false)
    window.addEventListener('mouseup', handleMouseUp)
    return () => window.removeEventListener('mouseup', handleMouseUp)
  }, [])

  // ────── Cell style helpers ──────

  const getCellStyle = useCallback((row, col) => {
    const key = `${row},${col}`
    return cellStyles[key] || {
      bold: false, italic: false, underline: false,
      bg: 'white', color: '#202124', align: 'left', fontSize: 13
    }
  }, [cellStyles])

  const updateCellStyle = useCallback((row, col, updates) => {
    const key = `${row},${col}`
    setCellStyles(prev => ({
      ...prev,
      [key]: { ...getCellStyle(row, col), ...updates }
    }))
  }, [getCellStyle])

  // ────── Cell editing ──────

  const startEditing = useCallback((row, col) => {
    setSelectedCell({ r: row, c: col })
    setSelectedRange(null)
    setEditingCell({ r: row, c: col })
    const cellData = engine.getCell(row, col)
    setEditValue(cellData.raw)
    setTimeout(() => cellInputRef.current?.focus(), 0)
  }, [engine])

  const commitEdit = useCallback((row, col) => {
    // Only commit if the value actually changed to avoid unnecessary recalculations
    const currentCell = engine.getCell(row, col)
    if (currentCell.raw !== editValue) {
      engine.setCell(row, col, editValue)
      forceRerender()
    }
    setEditingCell(null)
  }, [engine, editValue, forceRerender])

  const handleCellMouseDown = useCallback((row, col) => {
    if (editingCell && (editingCell.r !== row || editingCell.c !== col)) {
      commitEdit(editingCell.r, editingCell.c)
    }
    
    // If clicking on a cell that is already being edited, do nothing (let the input handle it)
    if (editingCell && editingCell.r === row && editingCell.c === col) return

    setSelectedCell({ r: row, c: col })
    setSelectedRange({ start: { r: row, c: col }, end: { r: row, c: col } })
    setIsDragging(true)
  }, [editingCell, commitEdit])

  const handleCellMouseEnter = useCallback((row, col) => {
    if (isDragging && selectedRange) {
      setSelectedRange(prev => ({ ...prev, end: { r: row, c: col } }))
    }
  }, [isDragging, selectedRange])

  const handleCellDoubleClick = useCallback((row, col) => {
    startEditing(row, col)
  }, [startEditing])

  // ────── Keyboard navigation ──────

  const handleKeyDown = useCallback((event, row, col) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      commitEdit(row, col)
      startEditing(Math.min(row + 1, engine.rows - 1), col)
    } else if (event.key === 'Tab') {
      event.preventDefault()
      commitEdit(row, col)
      startEditing(row, Math.min(col + 1, engine.cols - 1))
    } else if (event.key === 'Escape') {
      setEditValue(engine.getCell(row, col).raw)
      setEditingCell(null)
    } else if (event.key === 'ArrowDown') {
      event.preventDefault()
      commitEdit(row, col)
      startEditing(Math.min(row + 1, engine.rows - 1), col)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      commitEdit(row, col)
      startEditing(Math.max(row - 1, 0), col)
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault()
      commitEdit(row, col)
      if (col > 0) {
        startEditing(row, col - 1)
      } else if (row > 0) {
        startEditing(row - 1, engine.cols - 1)
      }
    } else if (event.key === 'ArrowRight') {
      event.preventDefault()
      commitEdit(row, col)
      startEditing(row, Math.min(col + 1, engine.cols - 1))
    }
  }, [engine, commitEdit, startEditing])

  // ────── Formula bar handlers ──────

  const handleFormulaBarKeyDown = useCallback((event) => {
    if (!editingCell) return
    handleKeyDown(event, editingCell.r, editingCell.c)
  }, [editingCell, handleKeyDown])

  const handleFormulaBarFocus = useCallback(() => {
    if (selectedCell && !editingCell) {
      setEditingCell(selectedCell)
      setEditValue(engine.getCell(selectedCell.r, selectedCell.c).raw)
    }
  }, [selectedCell, editingCell, engine])

  const handleFormulaBarChange = useCallback((value) => {
    if (!editingCell && selectedCell) setEditingCell(selectedCell)
    setEditValue(value)
  }, [editingCell, selectedCell])

  // ────── Undo / Redo ──────

  const handleUndo = useCallback(() => { if (engine.undo()) forceRerender() }, [engine, forceRerender])
  const handleRedo = useCallback(() => { if (engine.redo()) forceRerender() }, [engine, forceRerender])

  // ────── Sorting & Filtering ──────

  const handleSort = useCallback((colIndex) => {
    let nextType = 'asc'
    if (sortConfig && sortConfig.col === colIndex) {
      if (sortConfig.type === 'asc') nextType = 'desc'
      else if (sortConfig.type === 'desc') nextType = 'none'
    }
    if (nextType === 'none') {
      setSortConfig(null)
      engine.sortColumn(colIndex, 'none')
    } else {
      setSortConfig({ col: colIndex, type: nextType })
      engine.sortColumn(colIndex, nextType)
    }
    forceRerender()
  }, [engine, sortConfig, forceRerender])

  const openFilter = useCallback((colIndex) => {
    if (activeFilterCol === colIndex) {
      setActiveFilterCol(null)
    } else {
      setActiveFilterCol(colIndex)
      setFilterValues(engine.getUniqueValues(colIndex))
    }
  }, [activeFilterCol, engine])

  const toggleFilterValue = useCallback((val) => {
    if (activeFilterCol === null) return
    setColumnFilters(prev => {
      const next = { ...prev }
      if (!next[activeFilterCol]) {
        next[activeFilterCol] = new Set(filterValues)
      }
      const setCopy = new Set(next[activeFilterCol])
      if (setCopy.has(val)) setCopy.delete(val)
      else setCopy.add(val)
      
      next[activeFilterCol] = setCopy
      engine.applyFilters(next)
      forceRerender()
      return next
    })
  }, [activeFilterCol, filterValues, engine, forceRerender])
  
  const resetFilter = useCallback(() => {
    if (activeFilterCol === null) return
    setColumnFilters(prev => {
      const next = { ...prev }
      delete next[activeFilterCol]
      engine.applyFilters(next)
      forceRerender()
      return next
    })
  }, [activeFilterCol, engine, forceRerender])

  // ────── Copy / Paste ──────

  useEffect(() => {
    const onCopy = (e) => {
      // Don't intercept if user is typing in formula bar or editing cell
      if (document.activeElement?.tagName === 'INPUT' && !document.activeElement.classList.contains('cell-input-readonly')) {
        return
      }

      if (selectedRange) {
        const minRow = Math.min(selectedRange.start.r, selectedRange.end.r)
        const maxRow = Math.max(selectedRange.start.r, selectedRange.end.r)
        const minCol = Math.min(selectedRange.start.c, selectedRange.end.c)
        const maxCol = Math.max(selectedRange.start.c, selectedRange.end.c)

        let tsv = ''
        for (let r = minRow; r <= maxRow; r++) {
          const rowVals = []
          for (let c = minCol; c <= maxCol; c++) {
            const cell = engine.getCell(r, c)
            const val = cell.computed !== null && cell.computed !== '' ? String(cell.computed) : String(cell.raw)
            rowVals.push(val)
          }
          tsv += rowVals.join('\t') + (r === maxRow ? '' : '\n')
        }
        e.clipboardData.setData('text/plain', tsv)
        e.preventDefault()
      } else if (selectedCell) {
        const cell = engine.getCell(selectedCell.r, selectedCell.c)
        const val = cell.computed !== null && cell.computed !== '' ? String(cell.computed) : String(cell.raw)
        e.clipboardData.setData('text/plain', val)
        e.preventDefault()
      }
    }
    
    const onPaste = (e) => {
      // Don't intercept paste in formula bar
      if (document.activeElement?.classList.contains('formula-bar-input')) {
        return
      }

      if (!selectedCell) return
      
      const text = e.clipboardData.getData('text/plain')
      if (!text) return
      
      let rowsText = text.replace(/\r\n/g, '\n').split('\n')
      // Remove trailing empty line 
      if (rowsText.length > 0 && rowsText[rowsText.length - 1] === '') {
        rowsText.pop()
      }
      if (rowsText.length === 0) return
      
      const isMultiCell = rowsText.length > 1 || rowsText[0].includes('\t')
      
      // Let native paste run for single-cell pastes in inline edit mode
      if (document.activeElement?.tagName === 'INPUT' && !document.activeElement.classList.contains('cell-input-readonly') && !isMultiCell) {
        return
      }

      e.preventDefault()
      
      // Commit any inline edits BEFORE pasting the matrix over it
      if (editingCell && document.activeElement?.tagName === 'INPUT') {
        document.activeElement.blur()
      }
      
      const matrix = rowsText.map(r => r.split('\t'))
      engine.setCellMatrix(selectedCell.r, selectedCell.c, matrix)
      forceRerender()
    }

    document.addEventListener('copy', onCopy)
    document.addEventListener('paste', onPaste)
    return () => {
      document.removeEventListener('copy', onCopy)
      document.removeEventListener('paste', onPaste)
    }
  }, [selectedCell, selectedRange, editingCell, engine, forceRerender])

  // ────── Formatting toggles ──────

  const toggleBold = useCallback(() => {
    if (!selectedCell) return
    const style = getCellStyle(selectedCell.r, selectedCell.c)
    updateCellStyle(selectedCell.r, selectedCell.c, { bold: !style.bold })
  }, [selectedCell, getCellStyle, updateCellStyle])

  const toggleItalic = useCallback(() => {
    if (!selectedCell) return
    const style = getCellStyle(selectedCell.r, selectedCell.c)
    updateCellStyle(selectedCell.r, selectedCell.c, { italic: !style.italic })
  }, [selectedCell, getCellStyle, updateCellStyle])

  const toggleUnderline = useCallback(() => {
    if (!selectedCell) return
    const style = getCellStyle(selectedCell.r, selectedCell.c)
    updateCellStyle(selectedCell.r, selectedCell.c, { underline: !style.underline })
  }, [selectedCell, getCellStyle, updateCellStyle])

  const changeFontSize = useCallback((size) => {
    if (!selectedCell) return
    updateCellStyle(selectedCell.r, selectedCell.c, { fontSize: size })
  }, [selectedCell, updateCellStyle])

  const changeAlignment = useCallback((align) => {
    if (!selectedCell) return
    updateCellStyle(selectedCell.r, selectedCell.c, { align })
  }, [selectedCell, updateCellStyle])

  const changeFontColor = useCallback((color) => {
    if (!selectedCell) return
    updateCellStyle(selectedCell.r, selectedCell.c, { color })
  }, [selectedCell, updateCellStyle])

  const changeBackgroundColor = useCallback((color) => {
    if (!selectedCell) return
    updateCellStyle(selectedCell.r, selectedCell.c, { bg: color })
  }, [selectedCell, updateCellStyle])

  // ────── Clear operations ──────

  const clearSelectedCell = useCallback(() => {
    if (selectedRange) {
      const minRow = Math.min(selectedRange.start.r, selectedRange.end.r)
      const maxRow = Math.max(selectedRange.start.r, selectedRange.end.r)
      const minCol = Math.min(selectedRange.start.c, selectedRange.end.c)
      const maxCol = Math.max(selectedRange.start.c, selectedRange.end.c)
      
      for (let r = minRow; r <= maxRow; r++) {
        for (let c = minCol; c <= maxCol; c++) {
          engine.setCell(r, c, '')
          setCellStyles(prev => {
            const next = { ...prev };
            delete next[`${r},${c}`];
            return next;
          })
        }
      }
      forceRerender()
      setEditValue('')
    } else if (selectedCell) {
      engine.setCell(selectedCell.r, selectedCell.c, '')
      forceRerender()
      const key = `${selectedCell.r},${selectedCell.c}`
      setCellStyles(prev => { const next = { ...prev }; delete next[key]; return next })
      setEditValue('')
    }
  }, [selectedCell, selectedRange, engine, forceRerender])

  // ────── Global Keyboard Navigation for Undo/Redo & Delete ──────
  useEffect(() => {
    const handleGlobalKeyDown = (e) => {
      // Don't intercept if user is typing in formula bar or editing cell
      if (document.activeElement?.tagName === 'INPUT') {
        return
      }
      
      const cmdOrCtrl = e.metaKey || e.ctrlKey;
      
      if (cmdOrCtrl) {
        if (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey)) {
          e.preventDefault()
          handleRedo()
        } else if (e.key.toLowerCase() === 'z') {
          e.preventDefault()
          handleUndo()
        }
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        clearSelectedCell()
      }
    }

    document.addEventListener('keydown', handleGlobalKeyDown)
    return () => document.removeEventListener('keydown', handleGlobalKeyDown)
  }, [handleUndo, handleRedo, clearSelectedCell])

  const clearAllCells = useCallback(() => {
    for (let r = 0; r < engine.rows; r++) {
      for (let c = 0; c < engine.cols; c++) {
        engine.setCell(r, c, '')
      }
    }
    forceRerender()
    setCellStyles({})
    setSelectedCell(null)
    setEditingCell(null)
    setEditValue('')
  }, [engine, forceRerender])

  // ────── Row / Column operations ──────

  const insertRow = useCallback(() => {
    if (!selectedCell) return
    engine.insertRow(selectedCell.r)
    forceRerender()
    setSelectedCell({ r: selectedCell.r + 1, c: selectedCell.c })
  }, [selectedCell, engine, forceRerender])

  const deleteRow = useCallback(() => {
    if (!selectedCell) return
    engine.deleteRow(selectedCell.r)
    forceRerender()
    if (selectedCell.r >= engine.rows) {
      setSelectedCell({ r: engine.rows - 1, c: selectedCell.c })
    }
  }, [selectedCell, engine, forceRerender])

  const insertColumn = useCallback(() => {
    if (!selectedCell) return
    engine.insertColumn(selectedCell.c)
    forceRerender()
    setSelectedCell({ r: selectedCell.r, c: selectedCell.c + 1 })
  }, [selectedCell, engine, forceRerender])

  const deleteColumn = useCallback(() => {
    if (!selectedCell) return
    engine.deleteColumn(selectedCell.c)
    forceRerender()
    if (selectedCell.c >= engine.cols) {
      setSelectedCell({ r: selectedCell.r, c: engine.cols - 1 })
    }
  }, [selectedCell, engine, forceRerender])

  // ────── Derived state ──────

  const selectedCellStyle = useMemo(() => {
    return selectedCell ? getCellStyle(selectedCell.r, selectedCell.c) : null
  }, [selectedCell, getCellStyle])

  const getColumnLabel = useCallback((col) => {
    let label = ''
    let num = col + 1
    while (num > 0) {
      num--
      label = String.fromCharCode(65 + (num % 26)) + label
      num = Math.floor(num / 26)
    }
    return label
  }, [])

  const selectedCellLabel = selectedCell
    ? `${getColumnLabel(selectedCell.c)}${selectedCell.r + 1}`
    : 'No cell'

  // Formula bar shows the raw formula text, not the computed value
  // When editing, show the current editValue; otherwise show the cell's raw content
  // Note: This is different from the cell display, which shows computed values
  const formulaBarValue = editingCell
    ? editValue
    : (selectedCell ? engine.getCell(selectedCell.r, selectedCell.c).raw : '')

  // ────── Render ──────

  return (
    <div className="app-wrapper" onClick={() => setActiveFilterCol(null)}>
      <div className="app-header">
        <h2 className="app-title">📊 Spreadsheet App</h2>
      </div>

      <div className="main-content">

        {/* ── Toolbar ── */}
        <div className="toolbar">
          <div className="toolbar-group">
            <button className={`toolbar-btn bold-btn ${selectedCellStyle?.bold ? 'active' : ''}`} onClick={toggleBold} title="Bold">B</button>
            <button className={`toolbar-btn italic-btn ${selectedCellStyle?.italic ? 'active' : ''}`} onClick={toggleItalic} title="Italic">I</button>
            <button className={`toolbar-btn underline-btn ${selectedCellStyle?.underline ? 'active' : ''}`} onClick={toggleUnderline} title="Underline">U</button>
          </div>

          <div className="toolbar-group">
            <span className="toolbar-label">Size:</span>
            <select className="toolbar-select" value={selectedCellStyle?.fontSize || 13} onChange={(e) => changeFontSize(parseInt(e.target.value))}>
              {[8, 10, 11, 12, 13, 14, 16, 18, 20, 24].map(s => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>

          <div className="toolbar-group">
            <button className={`align-btn ${selectedCellStyle?.align === 'left' ? 'active' : ''}`} onClick={() => changeAlignment('left')} title="Align Left">⬤←</button>
            <button className={`align-btn ${selectedCellStyle?.align === 'center' ? 'active' : ''}`} onClick={() => changeAlignment('center')} title="Align Center">⬤</button>
            <button className={`align-btn ${selectedCellStyle?.align === 'right' ? 'active' : ''}`} onClick={() => changeAlignment('right')} title="Align Right">⬤→</button>
          </div>

          <div className="toolbar-group">
            <span className="toolbar-label">Text:</span>
            <input
              type="color"
              value={selectedCellStyle?.color || '#000000'}
              onChange={(e) => changeFontColor(e.target.value)}
              title="Font color"
              style={{ width: '32px', height: '32px', border: '1px solid #dadce0', cursor: 'pointer', borderRadius: '4px' }}
            />
          </div>

          <div className="toolbar-group">
            <span className="toolbar-label">Fill:</span>
            <select className="toolbar-select" value={selectedCellStyle?.bg || 'white'} onChange={(e) => changeBackgroundColor(e.target.value)}>
              <option value="white">White</option>
              <option value="#ffff99">Yellow</option>
              <option value="#99ffcc">Green</option>
              <option value="#ffcccc">Red</option>
              <option value="#cce5ff">Blue</option>
              <option value="#e0ccff">Purple</option>
              <option value="#ffd9b3">Orange</option>
              <option value="#f0f0f0">Gray</option>
            </select>
          </div>

          <div className="toolbar-group">
            <button className="toolbar-btn" onClick={handleUndo} disabled={!engine.canUndo()} title="Undo">↶ Undo</button>
            <button className="toolbar-btn" onClick={handleRedo} disabled={!engine.canRedo()} title="Redo">↷ Redo</button>
          </div>

          <div className="toolbar-group">
            <button className="toolbar-btn" onClick={insertRow} title="Insert Row">+ Row</button>
            <button className="toolbar-btn" onClick={deleteRow} title="Delete Row">- Row</button>
            <button className="toolbar-btn" onClick={insertColumn} title="Insert Column">+ Col</button>
            <button className="toolbar-btn" onClick={deleteColumn} title="Delete Column">- Col</button>
          </div>

          <div className="toolbar-group">
            <button className="toolbar-btn danger" onClick={clearSelectedCell}>✕ Cell</button>
            <button className="toolbar-btn danger" onClick={clearAllCells}>✕ All</button>
          </div>
        </div>

        {/* ── Formula Bar ── */}
        <div className="formula-bar">
          <span className="formula-bar-label">{selectedCellLabel}</span>
          <input
            className="formula-bar-input"
            value={formulaBarValue}
            onChange={(e) => handleFormulaBarChange(e.target.value)}
            onKeyDown={handleFormulaBarKeyDown}
            onFocus={handleFormulaBarFocus}
            placeholder="Select a cell then type, or enter a formula like =SUM(A1:A5)"
          />
        </div>

        {/* ── Grid ── */}
        <div className="grid-scroll">
          <table className="grid-table">
            <thead>
              <tr>
                <th className="col-header-blank"></th>
                {Array.from({ length: engine.cols }, (_, colIndex) => {
                  const isSortedAsc = sortConfig?.col === colIndex && sortConfig.type === 'asc'
                  const isSortedDesc = sortConfig?.col === colIndex && sortConfig.type === 'desc'
                  const isFiltered = columnFilters[colIndex] && columnFilters[colIndex].size < engine.getUniqueValues(colIndex).length
                  
                  return (
                  <th key={colIndex} className="col-header" style={{ position: 'relative' }}>
                    <div className="col-header-content">
                      <span>{getColumnLabel(colIndex)}</span>
                      <div className="col-header-icons">
                        <span 
                          className={`sort-icon ${isSortedAsc || isSortedDesc ? 'active' : ''}`} 
                          onClick={(e) => { e.stopPropagation(); handleSort(colIndex) }}
                          title="Sort Column"
                        >
                          {isSortedAsc ? '↑' : isSortedDesc ? '↓' : '↕'}
                        </span>
                        <span 
                          className={`filter-icon ${isFiltered ? 'active' : ''}`}
                          onClick={(e) => { e.stopPropagation(); openFilter(colIndex) }}
                          title="Filter Column"
                        >
                          {isFiltered ? '⧩' : '▽'}
                        </span>
                      </div>
                    </div>
                    {/* Filter Dropdown */}
                    {activeFilterCol === colIndex && (
                      <div className="filter-dropdown" onClick={e => e.stopPropagation()}>
                        <div className="filter-header">
                          <strong>Filter Data</strong>
                          <button onClick={resetFilter} className="filter-reset-btn">Reset</button>
                        </div>
                        <div className="filter-list">
                          {filterValues.map(val => {
                            const isChecked = !columnFilters[colIndex] || columnFilters[colIndex].has(val)
                            const displayVal = val === 'null' || val === '' ? '(Blanks)' : val
                            return (
                              <label key={val} className="filter-item">
                                <input 
                                  type="checkbox" 
                                  checked={isChecked} 
                                  onChange={() => toggleFilterValue(val)}
                                />
                                {displayVal}
                              </label>
                            )
                          })}
                        </div>
                      </div>
                    )}
                  </th>
                )})}
              </tr>
            </thead>
            <tbody>
              {engine.getVisibleRows().map((rowIndex) => (
                <tr key={rowIndex}>
                  <td className="row-header">{rowIndex + 1}</td>
                  {Array.from({ length: engine.cols }, (_, colIndex) => {
                    const isSelected = selectedCell?.r === rowIndex && selectedCell?.c === colIndex
                    const isInRange = selectedRange && (
                      rowIndex >= Math.min(selectedRange.start.r, selectedRange.end.r) &&
                      rowIndex <= Math.max(selectedRange.start.r, selectedRange.end.r) &&
                      colIndex >= Math.min(selectedRange.start.c, selectedRange.end.c) &&
                      colIndex <= Math.max(selectedRange.start.c, selectedRange.end.c)
                    )
                    const isEditing = editingCell?.r === rowIndex && editingCell?.c === colIndex
                    const cellData = engine.getCell(rowIndex, colIndex)
                    const style = cellStyles[`${rowIndex},${colIndex}`] || {}
                    const displayValue = cellData.error
                      ? cellData.error
                      : (cellData.computed !== null && cellData.computed !== '' ? String(cellData.computed) : cellData.raw)

                    return (
                      <td
                        key={colIndex}
                        className={`cell ${isSelected ? 'selected' : ''} ${isInRange && !isSelected ? 'in-range' : ''}`}
                        style={{ background: style.bg || (isInRange && !isSelected ? '#e8f0fe' : 'white') }}
                        onMouseDown={(e) => { e.preventDefault(); handleCellMouseDown(rowIndex, colIndex) }}
                        onMouseEnter={() => handleCellMouseEnter(rowIndex, colIndex)}
                        onDoubleClick={() => handleCellDoubleClick(rowIndex, colIndex)}
                      >
                        {isEditing ? (
                          <input
                            autoFocus
                            className="cell-input"
                            value={editValue}
                            onChange={(e) => setEditValue(e.target.value)}
                            onBlur={() => commitEdit(rowIndex, colIndex)}
                            onKeyDown={(e) => handleKeyDown(e, rowIndex, colIndex)}
                            ref={isSelected ? cellInputRef : undefined}
                            style={{
                              fontWeight: style.bold ? 'bold' : 'normal',
                              fontStyle: style.italic ? 'italic' : 'normal',
                              textDecoration: style.underline ? 'underline' : 'none',
                              color: style.color || '#202124',
                              fontSize: (style.fontSize || 13) + 'px',
                              textAlign: style.align || 'left',
                              background: style.bg || 'white',
                            }}
                          />
                        ) : (
                          <div
                            className={`cell-display align-${style.align || 'left'} ${cellData.error ? 'error' : ''}`}
                            style={{
                              fontWeight: style.bold ? 'bold' : 'normal',
                              fontStyle: style.italic ? 'italic' : 'normal',
                              textDecoration: style.underline ? 'underline' : 'none',
                              color: cellData.error ? '#d93025' : (style.color || '#202124'),
                              fontSize: (style.fontSize || 13) + 'px',
                            }}
                          >
                            {displayValue}
                          </div>
                        )}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className="footer-hint">
          Click a cell to edit · Enter/Tab/Arrow keys to navigate · Formulas: =A1+B1 · =SUM(A1:A5) · =AVG(A1:A5) · =MAX(A1:A5) · =MIN(A1:A5)
        </p>
      </div>
    </div>
  )
}
