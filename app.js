// --- State Management ---
let nodes = [];
let connections = [];
let groups = [];
let selectedElementIds = [];
let selectedConnectionId = null;
let isTypingLineLabel = false;
let lastConnectionClickTime = 0;
let lastConnectionClickId = null;
let currentProjectName = "Untitled Project";

const urlParams = new URLSearchParams(window.location.search);
let currentMapId = urlParams.get('mapId') || "main"; // URL에 mapId가 있으면 사용, 없으면 "main" 사용

let zoom = 1.0;
let pan = { x: 0, y: 0 };
let gridSnapping = true;
const GRID_SIZE = 15;

// Undo/Redo Stacks
let undoStack = [];
let redoStack = [];

// Theme State
let theme = 'dark';
let boardStyle = 'slate';

// Drag & Interactivity State
let dragMode = null; // 'pan', 'drag-element', 'resize', 'connect', 'marquee'
let dragStartMouse = { x: 0, y: 0 };
let dragStartPan = { x: 0, y: 0 };
let dragStartElementPos = {}; // Maps element ID to its start coordinates {x, y, w, h}
let dragStartAllNodesPos = {}; // Caches starting coordinates for all nodes during drag
let marqueeStartCanvas = { x: 0, y: 0 };
let tempConnectionStartId = null;
let activeResizerId = null;
let activeResizerType = null; // 'node' or 'group'
let isSpacePressed = false;
let connectionDragStyle = 'default'; // 'default' or 'dotted-no-arrow'
let maybeConnectStartId = null;
let isGroupCtrlDrag = false;

// Print Frame state (aspect ratio 1.414 for A3 landscape)
let printFrame = {
    active: false,
    x: 0,
    y: 0,
    width: 1414,
    height: 1000
};

// Default styles for new nodes and lines (Scapple style defaults)
let defaultNodeStyle = {
    bgColor: 'transparent',
    borderColor: 'transparent',
    borderStyle: 'none',
    borderWidth: 0,
    textColor: '#1f2937',
    fontSize: 14,
    isBold: false,
    isItalic: false,
    isUnderline: false,
    isStrike: false,
    shadow: false,
    align: 'center',
    boxStyle: 'normal',
    wordWrapStyle: 'word'
};

let defaultLineStyle = {
    arrow: true,
    lineStyle: 'dashed',
    lineType: 'straight',
    color: '',
    label: '',
    labelColor: '#cbd5e1',
    labelSize: 12,
    labelBold: false,
    labelItalic: false
};

// DOM Cache
const canvasContainer = document.getElementById('canvas-container');
const canvasViewport = document.getElementById('canvas-viewport');
const canvasGrid = document.getElementById('canvas-grid');
const canvasElements = document.getElementById('canvas-elements');
const connectionsGroup = document.getElementById('connections-group');
const tempConnectionLine = document.getElementById('temp-connection-line');
const selectionMarquee = document.getElementById('selection-marquee');
const formatSidebar = document.getElementById('format-sidebar');
const projectNameBadge = document.getElementById('project-name-badge');
const saveModal = document.getElementById('save-modal');
const loadModal = document.getElementById('load-modal');
const inputSaveProjectName = document.getElementById('input-save-project-name');

// Sidebar Fields
const inputFontSize = document.getElementById('input-font-size');
const inputTextColor = document.getElementById('input-text-color');
const inputWordWrap = document.getElementById('input-word-wrap');
const inputBgColor = document.getElementById('input-bg-color');
const inputBgOpacity = document.getElementById('input-bg-opacity');
const opacityValue = document.getElementById('opacity-value');
const inputBorderStyle = document.getElementById('input-border-style');
const inputBorderWidth = document.getElementById('input-border-width');
const inputBorderColor = document.getElementById('input-border-color');
const inputShadow = document.getElementById('input-shadow');
const inputBoxStyle = document.getElementById('input-box-style');
const inputGroupBehavior = document.getElementById('input-group-behavior');
const groupBehaviorRow = document.getElementById('group-behavior-row');

// Connection line properties elements
const inputLineType = document.getElementById('input-line-type');
const inputLineStyle = document.getElementById('input-line-style');
const inputLineArrow = document.getElementById('input-line-arrow');
const inputLineColor = document.getElementById('input-line-color');
const lineSection = document.getElementById('style-group-line');

// Connection line label elements
const inputLineLabel = document.getElementById('input-line-label');
const inputLineLabelSize = document.getElementById('input-line-label-size');
const inputLineLabelColor = document.getElementById('input-line-label-color');
const btnLineLabelBold = document.getElementById('btn-line-label-bold');
const btnLineLabelItalic = document.getElementById('btn-line-label-italic');

// Initialize App
window.addEventListener('DOMContentLoaded', () => {
    // 1. Theme Check & Load
    const savedTheme = localStorage.getItem('mindmap_theme');
    if (savedTheme) {
        theme = savedTheme;
        document.body.className = theme === 'dark' ? 'dark-theme' : 'light-theme';
        updateThemeToggleIcons();
    }
    
    // 2. Load map from LocalStorage
    loadFromFirestore();
    
    // 3. Setup Board Style (Whiteboard/Chalkboard)
    const savedBoardStyle = localStorage.getItem('mindmap_board_style') || 'slate';
    applyBoardStyle(savedBoardStyle);
    document.getElementById('canvas-style-select').value = savedBoardStyle;
    
    // 4. Setup Events
    setupCanvasEvents();
    setupToolbarEvents();
    setupSidebarEvents();
    setupShortcutModalEvents();
    setupProjectModalEvents();
    setupGlobalKeyboardEvents();
    setupPaletteEvents();
    
    // 5. Setup Clipboard Paste Listener for screenshots
    window.addEventListener('paste', handlePasteEvent);
    
    // 6. Initial Render
    centerCanvas();
    syncDOM();
    updateUndoRedoButtons();
});



// --- Theme Management ---
function toggleTheme() {
    theme = theme === 'dark' ? 'light' : 'dark';
    document.body.className = theme === 'dark' ? 'dark-theme' : 'light-theme';
    localStorage.setItem('mindmap_theme', theme);
    updateThemeToggleIcons();
    showToast(`Switched to ${theme === 'dark' ? 'Dark' : 'Light'} theme`, 'success');
}

function updateThemeToggleIcons() {
    const sunIcon = document.querySelector('.sun-icon');
    const moonIcon = document.querySelector('.moon-icon');
    if (theme === 'dark') {
        sunIcon.style.display = 'block';
        moonIcon.style.display = 'none';
    } else {
        sunIcon.style.display = 'none';
        moonIcon.style.display = 'block';
    }
}

function applyBoardStyle(style) {
    boardStyle = style;
    localStorage.setItem('mindmap_board_style', style);
    document.body.classList.remove('canvas-theme-slate', 'canvas-theme-whiteboard', 'canvas-theme-chalkboard', 'canvas-theme-graphpaper');
    
    if (style === 'whiteboard') {
        document.body.classList.add('canvas-theme-whiteboard');
    } else if (style === 'chalkboard') {
        document.body.classList.add('canvas-theme-chalkboard');
    } else if (style === 'graphpaper') {
        document.body.classList.add('canvas-theme-graphpaper');
    } else {
        document.body.classList.add('canvas-theme-slate');
    }
}

// --- Coordinate Conversions ---
function clientToCanvas(clientX, clientY) {
    const rect = canvasContainer.getBoundingClientRect();
    const x = (clientX - rect.left - pan.x) / zoom;
    const y = (clientY - rect.top - pan.y) / zoom;
    return { x, y };
}

function canvasToClient(canvasX, canvasY) {
    const rect = canvasContainer.getBoundingClientRect();
    const x = canvasX * zoom + pan.x + rect.left;
    const y = canvasY * zoom + pan.y + rect.top;
    return { x, y };
}

// --- Viewport Transform (Pan & Zoom) ---
function updateViewportTransform() {
    canvasViewport.style.transform = `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`;
    document.getElementById('zoom-indicator').innerText = `${Math.round(zoom * 100)}%`;
}

function zoomAt(clientX, clientY, factor) {
    const rect = canvasContainer.getBoundingClientRect();
    const mouseX = clientX - rect.left;
    const mouseY = clientY - rect.top;

    const canvasX = (mouseX - pan.x) / zoom;
    const canvasY = (mouseY - pan.y) / zoom;

    let newZoom = zoom * factor;
    newZoom = Math.max(0.15, Math.min(newZoom, 4.0));
    
    pan.x = mouseX - canvasX * newZoom;
    pan.y = mouseY - canvasY * newZoom;
    zoom = newZoom;

    updateViewportTransform();
}

function centerCanvas() {
    // If elements exist, fit view to them. Otherwise reset to default center
    if (nodes.length === 0 && groups.length === 0) {
        const rect = canvasContainer.getBoundingClientRect();
        zoom = 1.0;
        pan = {
            x: rect.width / 2,
            y: rect.height / 2
        };
        updateViewportTransform();
    } else {
        resetZoom(false); // Reset/fit silently
    }
}

// --- Element Management & Factories ---
function addNode(canvasX, canvasY, initialText = 'Double click to edit') {
    saveHistory();
    const id = 'node_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5);
    
    let snappedX = canvasX - 75;
    let snappedY = canvasY - 22;
    if (gridSnapping) {
        snappedX = Math.round(snappedX / GRID_SIZE) * GRID_SIZE;
        snappedY = Math.round(snappedY / GRID_SIZE) * GRID_SIZE;
    }

    const newNode = {
        id: id,
        type: 'node',
        text: initialText,
        x: snappedX,
        y: snappedY,
        width: 150,
        height: 48,
        bgColor: defaultNodeStyle.bgColor,
        borderColor: defaultNodeStyle.borderColor,
        borderStyle: defaultNodeStyle.borderStyle,
        borderWidth: defaultNodeStyle.borderWidth,
        textColor: defaultNodeStyle.textColor,
        fontSize: defaultNodeStyle.fontSize,
        isBold: defaultNodeStyle.isBold,
        isItalic: defaultNodeStyle.isItalic,
        isUnderline: defaultNodeStyle.isUnderline,
        isStrike: defaultNodeStyle.isStrike,
        shadow: defaultNodeStyle.shadow,
        boxStyle: defaultNodeStyle.boxStyle || 'normal',
        align: defaultNodeStyle.align || 'center',
        isResized: false,
        wordWrapStyle: defaultNodeStyle.wordWrapStyle || 'word'
    };

    nodes.push(newNode);
    syncDOM();
    selectElement(id, false);
    
    // Automatically trigger edit mode for the new node
    setTimeout(() => {
        const nodeEl = document.getElementById(id);
        if (nodeEl) triggerNodeEdit(nodeEl);
    }, 50);

   saveToFirestore();
}

function createNoteFromPalette(canvasX, canvasY, type, styleId) {
    saveHistory();
    const id = 'node_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5);
    
    let snappedX = canvasX - 75;
    let snappedY = canvasY - 22;
    if (gridSnapping) {
        snappedX = Math.round(snappedX / GRID_SIZE) * GRID_SIZE;
        snappedY = Math.round(snappedY / GRID_SIZE) * GRID_SIZE;
    }

    // Default note props
    let props = {
        bgColor: 'transparent',
        borderColor: 'transparent',
        borderStyle: 'none',
        borderWidth: 0,
        textColor: theme === 'dark' ? '#f3f4f6' : '#1f2937',
        fontSize: 14,
        isBold: false,
        isItalic: false,
        isUnderline: false,
        isStrike: false,
        shadow: false,
        boxStyle: 'normal',
        align: 'center',
        isResized: false,
        wordWrapStyle: defaultNodeStyle.wordWrapStyle || 'word'
    };

    // Apply preset or sticky styling
    if (type === 'preset') {
        if (styleId === 'default') {
            // Already default props
        } else if (styleId === 'blue-bubble') {
            props.bgColor = '#e0f2fe';
            props.borderColor = '#0284c7';
            props.borderStyle = 'solid';
            props.borderWidth = 1.5;
            props.textColor = '#0369a1';
        } else if (styleId === 'brown-bubble') {
            props.bgColor = '#fdf8f6';
            props.borderColor = '#8c6239';
            props.borderStyle = 'solid';
            props.borderWidth = 1.5;
            props.textColor = '#5c3f21';
        } else if (styleId === 'green-bubble') {
            props.bgColor = '#f0fdf4';
            props.borderColor = '#16a34a';
            props.borderStyle = 'solid';
            props.borderWidth = 1.5;
            props.textColor = '#166534';
        } else if (styleId === 'pink-bubble') {
            props.bgColor = '#fdf2f8';
            props.borderColor = '#db2777';
            props.borderStyle = 'solid';
            props.borderWidth = 1.5;
            props.textColor = '#9d174d';
        } else if (styleId === 'red-text') {
            props.textColor = '#ef4444';
        } else if (styleId === 'title-text') {
            props.fontSize = 24;
            props.isBold = true;
        } else if (styleId === 'yellow-bubble') {
            props.bgColor = '#fefce8';
            props.borderColor = '#ca8a04';
            props.borderStyle = 'solid';
            props.borderWidth = 1.5;
            props.textColor = '#854d0e';
        }
    } else if (type === 'sticky') {
        props.boxStyle = 'sticky';
        props.borderStyle = 'solid';
        props.borderWidth = 1;
        props.shadow = true;
        
        if (styleId === 'yellow') {
            props.bgColor = '#fef3c7';
            props.borderColor = '#fcd34d';
            props.textColor = '#78350f';
        } else if (styleId === 'pink') {
            props.bgColor = '#fce7f3';
            props.borderColor = '#fbcfe8';
            props.textColor = '#9d174d';
        } else if (styleId === 'blue') {
            props.bgColor = '#e0f2fe';
            props.borderColor = '#bae6fd';
            props.textColor = '#0369a1';
        } else if (styleId === 'green') {
            props.bgColor = '#dcfce7';
            props.borderColor = '#bbf7d0';
            props.textColor = '#15803d';
        } else if (styleId === 'purple') {
            props.bgColor = '#f3e8ff';
            props.borderColor = '#e9d5ff';
            props.textColor = '#6b21a8';
        }
    }

    const newNode = {
        id: id,
        type: 'node',
        text: 'New Note',
        x: snappedX,
        y: snappedY,
        width: 150,
        height: 48,
        ...props
    };

    nodes.push(newNode);
    syncDOM();
    selectElement(id, false);
    
    // Automatically trigger edit mode for the new node
    setTimeout(() => {
        const nodeEl = document.getElementById(id);
        if (nodeEl) triggerNodeEdit(nodeEl);
    }, 50);

    saveToFirestore();
    showToast("Note created from palette", "success");
}

function addGroup(canvasX, canvasY) {
    saveHistory();
    const id = 'group_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5);
    
    let snappedX = canvasX - 150;
    let snappedY = canvasY - 100;
    if (gridSnapping) {
        snappedX = Math.round(snappedX / GRID_SIZE) * GRID_SIZE;
        snappedY = Math.round(snappedY / GRID_SIZE) * GRID_SIZE;
    }

    const newGroup = {
        id: id,
        type: 'group',
        title: 'New Group Box',
        x: snappedX,
        y: snappedY,
        width: 300,
        height: 200,
        bgColor: theme === 'dark' ? '#3182ce' : '#3182ce',
        opacity: 10, // Percent (10%)
        borderColor: '#3182ce',
        borderStyle: 'dashed',
        borderWidth: 2,
        shadow: false,
        behavior: 'move-contents'
    };

    groups.push(newGroup);
    syncDOM();
    selectElement(id, false);
    saveToLocalStorage();
    saveToFirestore();
}

function deleteSelectedElements() {
    if (selectedElementIds.length === 0 && !selectedConnectionId) return;
    
    saveHistory();
    
    if (selectedElementIds.length > 0) {
        const idsToRemove = new Set(selectedElementIds);
        
        // Remove nodes
        nodes = nodes.filter(n => !idsToRemove.has(n.id));
        
        // Remove groups
        groups = groups.filter(g => !idsToRemove.has(g.id));
        
        // Remove connections connected to removed nodes
        connections = connections.filter(c => !idsToRemove.has(c.fromNodeId) && !idsToRemove.has(c.toNodeId));
        
        selectedElementIds = [];
        showToast("Deleted selected elements", "danger");
    }
    
    if (selectedConnectionId) {
        connections = connections.filter(c => c.id !== selectedConnectionId);
        selectedConnectionId = null;
        showToast("Deleted connection line", "danger");
    }
    
    syncDOM();
    updateSidebar();
    saveToLocalStorage();
    saveToFirestore();
}

// --- Connection Logic ---
function toggleConnection(nodeIdA, nodeIdB) {
    if (nodeIdA === nodeIdB) return;
    
    saveHistory();
    
    const existingIndex = connections.findIndex(c => 
        (c.fromNodeId === nodeIdA && c.toNodeId === nodeIdB) || 
        (c.fromNodeId === nodeIdB && c.toNodeId === nodeIdA)
    );
    
    if (existingIndex > -1) {
        // Already connected, disconnect
        connections.splice(existingIndex, 1);
        showToast("Connected notes unlinked", "success");
    } else {
        // Connect notes (Default: arrow is true, matches new request!)
        const connId = 'conn_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5);
        connections.push({
            id: connId,
            fromNodeId: nodeIdA,
            toNodeId: nodeIdB,
            arrow: defaultLineStyle.arrow !== false,
            lineStyle: defaultLineStyle.lineStyle || 'dashed',
            lineType: defaultLineStyle.lineType || 'straight',
            color: defaultLineStyle.color || '',
            label: defaultLineStyle.label || '',
            labelColor: defaultLineStyle.labelColor || '',
            labelSize: defaultLineStyle.labelSize || 12,
            labelBold: !!defaultLineStyle.labelBold,
            labelItalic: !!defaultLineStyle.labelItalic
        });
        showToast("Notes connected", "success");
    }
    
    syncDOM();
    saveToLocalStorage();
    saveToFirestore();
}

function toggleOrCreateConnection(nodeIdA, nodeIdB, dragStyle) {
    if (nodeIdA === nodeIdB) return;
    
    saveHistory();
    
    const existingIndex = connections.findIndex(c => 
        (c.fromNodeId === nodeIdA && c.toNodeId === nodeIdB) || 
        (c.fromNodeId === nodeIdB && c.toNodeId === nodeIdA)
    );
    
    if (dragStyle === 'dotted-no-arrow') {
        if (existingIndex > -1) {
            // Upgrade existing connection style parameters instead of unlinking
            connections[existingIndex].lineStyle = 'dotted';
            connections[existingIndex].arrow = false;
            showToast("Connection styled to dotted (no arrow)", "success");
        } else {
            // Create a new dotted connection without arrowhead
            const connId = 'conn_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5);
            connections.push({
                id: connId,
                fromNodeId: nodeIdA,
                toNodeId: nodeIdB,
                arrow: false,
                lineStyle: 'dotted',
                lineType: defaultLineStyle.lineType || 'straight',
                color: defaultLineStyle.color || '',
                label: defaultLineStyle.label || '',
                labelColor: defaultLineStyle.labelColor || '',
                labelSize: defaultLineStyle.labelSize || 12,
                labelBold: !!defaultLineStyle.labelBold,
                labelItalic: !!defaultLineStyle.labelItalic
            });
            showToast("Dotted connection created", "success");
        }
    } else {
        // Default behavior (normal toggle)
        if (existingIndex > -1) {
            connections.splice(existingIndex, 1);
            showToast("Connected notes unlinked", "success");
        } else {
            const connId = 'conn_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5);
            connections.push({
                id: connId,
                fromNodeId: nodeIdA,
                toNodeId: nodeIdB,
                arrow: defaultLineStyle.arrow !== false,
                lineStyle: defaultLineStyle.lineStyle || 'dashed',
                lineType: defaultLineStyle.lineType || 'straight',
                color: defaultLineStyle.color || '',
                label: defaultLineStyle.label || '',
                labelColor: defaultLineStyle.labelColor || '',
                labelSize: defaultLineStyle.labelSize || 12,
                labelBold: !!defaultLineStyle.labelBold,
                labelItalic: !!defaultLineStyle.labelItalic
            });
            showToast("Notes connected", "success");
        }
    }
    
    syncDOM();
    updateSidebar();
    saveToLocalStorage();
    saveToFirestore();
}

// --- DOM Rendering Engine (Virtual DOM sync style) ---
function syncDOM() {
    // 1. Render Group Boxes
    groups.forEach(group => {
        let el = document.getElementById(group.id);
        if (!el) {
            el = createGroupDOM(group);
            canvasElements.appendChild(el);
        }
        updateGroupDOM(el, group);
    });

    // 2. Render Node Divs
    nodes.forEach(node => {
        let el = document.getElementById(node.id);
        if (!el) {
            el = createNodeDOM(node);
            canvasElements.appendChild(el);
        }
        updateNodeDOM(el, node);
        
        // Measure auto-rendered size for accurate connection point endpoints
        if (!node.isResized) {
            node.width = el.offsetWidth;
            node.height = el.offsetHeight;
        }
    });

    // 3. Remove Deleted Elements from DOM
    const validIds = new Set([...nodes.map(n => n.id), ...groups.map(g => g.id)]);
    const domElements = canvasElements.querySelectorAll('.mind-node, .group-box');
    domElements.forEach(el => {
        if (!validIds.has(el.id)) {
            el.remove();
        }
    });

    // 4. Render Connection Lines SVG
    renderConnections();
    
    // 5. Update Print Frame DOM
    updatePrintFrameDOM();
}

// --- Note DOM Creators/Updaters ---
function createNodeDOM(node) {
    const el = document.createElement('div');
    el.id = node.id;
    el.className = 'mind-node';
    
    // Support Image Nodes
    if (node.imageSrc) {
        const img = document.createElement('img');
        img.src = node.imageSrc;
        img.className = 'node-image';
        img.style.width = '100%';
        img.style.height = '100%';
        img.style.objectFit = 'contain';
        img.style.pointerEvents = 'none'; // Drag falls through to the node
        el.appendChild(img);
    } else {
        const textEl = document.createElement('div');
        textEl.className = 'node-text';
        el.appendChild(textEl);
    }
    
    // Add connection port (drag from right port to connect)
    const port = document.createElement('div');
    port.className = 'node-port port-right';
    port.title = 'Drag to connect notes';
    el.appendChild(port);
    
    // Add resize handle
    const resizer = document.createElement('div');
    resizer.className = 'resize-handle handle-se';
    el.appendChild(resizer);
    
    // Add node-specific events
    el.addEventListener('mousedown', (e) => handleElementMouseDown(e, node, 'node'));
    port.addEventListener('mousedown', (e) => handlePortMouseDown(e, node.id));
    resizer.addEventListener('mousedown', (e) => handleResizerMouseDown(e, node.id, 'node'));
    
    el.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        triggerNodeEdit(el);
    });
    
    return el;
}

function updateNodeDOM(el, node) {
    el.style.left = node.x + 'px';
    el.style.top = node.y + 'px';
    
    if (node.isResized) {
        el.style.width = node.width + 'px';
        el.style.height = node.height + 'px';
    } else {
        el.style.width = '';
        el.style.height = '';
    }
    
    el.style.backgroundColor = node.bgColor;
    el.style.borderColor = node.borderColor;
    el.style.borderStyle = node.borderStyle;
    el.style.borderWidth = node.borderWidth + 'px';
    el.style.color = node.textColor;
    el.style.boxShadow = node.shadow ? 'var(--shadow-md)' : 'none';
    el.classList.toggle('no-shadow', !node.shadow);
    el.classList.toggle('sticky-note', node.boxStyle === 'sticky');
    
    const textEl = el.querySelector('.node-text');
    if (textEl) {
        if (!el.classList.contains('editing')) {
            textEl.innerText = node.text;
            if (window.renderMathInElement) {
                renderMathInElement(textEl, {
                    delimiters: [
                        {left: '$$', right: '$$', display: true},
                        {left: '$', right: '$', display: false},
                        {left: '\\(', right: '\\)', display: false},
                        {left: '\\[', right: '\\]', display: true}
                    ],
                    throwOnError: false
                });
            }
        }
        
        // Text formatting
        textEl.style.fontSize = node.fontSize + 'px';
        textEl.style.fontWeight = node.isBold ? '700' : '500';
        textEl.style.fontStyle = node.isItalic ? 'italic' : 'normal';
        
        let textDecorations = [];
        if (node.isUnderline) textDecorations.push('underline');
        if (node.isStrike) textDecorations.push('line-through');
        textEl.style.textDecoration = textDecorations.length > 0 ? textDecorations.join(' ') : 'none';
        
        textEl.style.textAlign = node.align;
        
        // Word Wrap / Break formatting
        if (node.wordWrapStyle === 'character') {
            textEl.style.wordBreak = 'break-all';
        } else {
            textEl.style.wordBreak = 'keep-all';
            textEl.style.overflowWrap = 'break-word';
        }
    }

    // Selected state
    const isSelected = selectedElementIds.includes(node.id);
    el.classList.toggle('selected', isSelected);
}

function triggerNodeEdit(nodeEl) {
    if (nodeEl.classList.contains('editing')) return;
    const textEl = nodeEl.querySelector('.node-text');
    if (!textEl) return; // Images are not editable as text
    
    const node = nodes.find(n => n.id === nodeEl.id);
    if (node) {
        textEl.innerText = node.text;
    }
    
    nodeEl.classList.add('editing');
    textEl.contentEditable = "true";
    
    // Save original text in case they hit Escape
    const originalText = textEl.innerText;
    
    textEl.focus();
    
    // Select all text
    const range = document.createRange();
    range.selectNodeContents(textEl);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    
    // Block drag while editing
    textEl.addEventListener('keydown', function keyHandler(e) {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            textEl.blur();
        } else if (e.key === 'Escape') {
            textEl.innerText = originalText;
            textEl.blur();
        }
    });
    
    textEl.addEventListener('blur', function blurHandler() {
        textEl.contentEditable = "false";
        nodeEl.classList.remove('editing');
        
        const newText = textEl.innerText.trim();
        const node = nodes.find(n => n.id === nodeEl.id);
        if (node && node.text !== newText) {
            saveHistory();
            node.text = newText || "Empty Note";
            syncDOM();
            saveToLocalStorage();
            saveToFirestore();
        }
        
        textEl.removeEventListener('blur', blurHandler);
        textEl.removeEventListener('keydown', keyHandler);
    });
}

// --- Group Box DOM Creators/Updaters ---
function createGroupDOM(group) {
    const el = document.createElement('div');
    el.id = group.id;
    el.className = 'group-box';
    
    const titleEl = document.createElement('div');
    titleEl.className = 'group-title';
    el.appendChild(titleEl);
    
    // Add resize handle
    const resizer = document.createElement('div');
    resizer.className = 'resize-handle handle-se';
    el.appendChild(resizer);
    
    // Add Group Events
    el.addEventListener('mousedown', (e) => handleElementMouseDown(e, group, 'group'));
    resizer.addEventListener('mousedown', (e) => handleResizerMouseDown(e, group.id, 'group'));
    
    titleEl.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        triggerGroupTitleEdit(titleEl, group.id);
    });
    
    return el;
}

function updateGroupDOM(el, group) {
    el.style.left = group.x + 'px';
    el.style.top = group.y + 'px';
    el.style.width = group.width + 'px';
    el.style.height = group.height + 'px';
    
    // Handle hex to rgb for custom opacity
    const hex = group.bgColor;
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    
    el.style.backgroundColor = `rgba(${r}, ${g}, ${b}, ${group.opacity / 100})`;
    el.style.borderColor = group.borderColor;
    el.style.borderStyle = group.borderStyle;
    el.style.borderWidth = group.borderWidth + 'px';
    el.style.boxShadow = group.shadow ? 'var(--shadow-md)' : 'none';
    el.classList.toggle('no-shadow', !group.shadow);
    el.classList.toggle('sticky-note', group.boxStyle === 'sticky');
    
    const titleEl = el.querySelector('.group-title');
    if (!titleEl.classList.contains('editing')) {
        titleEl.innerText = group.title;
    }
    
    // Selected state
    const isSelected = selectedElementIds.includes(group.id);
    el.classList.toggle('selected', isSelected);
}

function triggerGroupTitleEdit(titleEl, groupId) {
    titleEl.classList.add('editing');
    titleEl.contentEditable = "true";
    const originalTitle = titleEl.innerText;
    titleEl.focus();
    
    titleEl.addEventListener('keydown', function keyHandler(e) {
        if (e.key === 'Enter') {
            e.preventDefault();
            titleEl.blur();
        } else if (e.key === 'Escape') {
            titleEl.innerText = originalTitle;
            titleEl.blur();
        }
    });
    
    titleEl.addEventListener('blur', function blurHandler() {
        titleEl.contentEditable = "false";
        titleEl.classList.remove('editing');
        
        const newTitle = titleEl.innerText.trim();
        const group = groups.find(g => g.id === groupId);
        if (group && group.title !== newTitle) {
            saveHistory();
            group.title = newTitle || "Untitled Group";
            syncDOM();
            saveToLocalStorage();
            saveToFirestore();
        }
        
        titleEl.removeEventListener('blur', blurHandler);
        titleEl.removeEventListener('keydown', keyHandler);
    });
}

// --- Render SVG Connections ---
function renderConnections() {
    connectionsGroup.innerHTML = '';
    
    connections.forEach(conn => {
        const nodeA = nodes.find(n => n.id === conn.fromNodeId);
        const nodeB = nodes.find(n => n.id === conn.toNodeId);
        
        if (!nodeA || !nodeB) return;
        
        const pts = getConnectionPoints(nodeA, nodeB);
        const isCurved = conn.lineType === 'curved';
        const pathData = isCurved 
            ? getBezierPath(pts.startX, pts.startY, pts.endX, pts.endY)
            : `M ${pts.startX} ${pts.startY} L ${pts.endX} ${pts.endY}`;
        
        const isSelected = selectedConnectionId === conn.id;
        
        // Render Hitbox path for easier hovering/selecting
        const hitboxPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        hitboxPath.setAttribute('d', pathData);
        hitboxPath.setAttribute('class', 'connection-hitbox');
        
        // Render Visual path
        const visualPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        visualPath.setAttribute('d', pathData);
        visualPath.setAttribute('class', `connection-path ${isSelected ? 'selected' : ''}`);
        
        // Dynamic coloring of line and arrow
        const lineColor = conn.color || (isSelected ? 'var(--accent-color)' : 'var(--connection-line)');
        visualPath.style.stroke = lineColor;
        visualPath.style.color = lineColor; // Sets currentColor for marker path!
        
        // Dynamic line styling (solid, dashed, dotted)
        if (conn.lineStyle === 'dashed') {
            visualPath.setAttribute('stroke-dasharray', '6,4');
        } else if (conn.lineStyle === 'dotted') {
            visualPath.setAttribute('stroke-dasharray', '2,3');
        } else {
            visualPath.removeAttribute('stroke-dasharray');
        }
        
        // Arrowhead toggle
        const showArrow = conn.arrow !== false;
        if (showArrow) {
            visualPath.setAttribute('marker-end', isSelected ? 'url(#arrow-selected)' : 'url(#arrow)');
        } else {
            visualPath.removeAttribute('marker-end');
        }
        
        // Event handlers for the connection
        const handleLineClick = (e) => {
            e.stopPropagation();
            
            const currentTime = Date.now();
            if (lastConnectionClickId === conn.id && currentTime - lastConnectionClickTime < 300) {
                // Trigger double click action (splitting line)
                lastConnectionClickTime = 0;
                lastConnectionClickId = null;
                triggerLineSplit(conn, e);
            } else {
                lastConnectionClickTime = currentTime;
                lastConnectionClickId = conn.id;
                selectConnection(conn.id);
            }
        };

        hitboxPath.addEventListener('mousedown', handleLineClick);
        
        connectionsGroup.appendChild(hitboxPath);
        connectionsGroup.appendChild(visualPath);

        // Render label if it has text
        if (conn.label) {
            const textPathId = `text_path_${conn.id}`;
            const textPathHelper = document.createElementNS('http://www.w3.org/2000/svg', 'path');
            textPathHelper.setAttribute('id', textPathId);
            
            // Flip text helper path direction if drawing right-to-left so text is drawn right-side up
            let textPathData = pathData;
            if (pts.startX > pts.endX) {
                textPathData = isCurved
                    ? getBezierPath(pts.endX, pts.endY, pts.startX, pts.startY)
                    : `M ${pts.endX} ${pts.endY} L ${pts.startX} ${pts.startY}`;
            }
            textPathHelper.setAttribute('d', textPathData);
            textPathHelper.setAttribute('fill', 'none');
            textPathHelper.setAttribute('stroke', 'none');
            connectionsGroup.appendChild(textPathHelper);
            
            const dist = Math.hypot(pts.endX - pts.startX, pts.endY - pts.startY);
            const labelSize = conn.labelSize || 12;
            const maxLength = Math.max(15, Math.floor((dist - 30) / (labelSize * 0.55)));
            const lines = getWrappedLines(conn.label, maxLength);
            
            const lineSpacing = labelSize * 1.25;
            const totalHeight = (lines.length - 1) * lineSpacing;
            const startYOffset = - totalHeight / 2;
            
            lines.forEach((lineText, idx) => {
                const textEl = document.createElementNS('http://www.w3.org/2000/svg', 'text');
                const dy = startYOffset + (idx * lineSpacing);
                textEl.setAttribute('dy', `${dy}px`);
                textEl.setAttribute('font-size', `${labelSize}px`);
                textEl.setAttribute('fill', conn.labelColor || '#cbd5e1');
                textEl.setAttribute('text-anchor', 'middle');
                textEl.style.pointerEvents = 'none'; // Avoid blocking mouse events on connection line
                
                if (conn.labelBold) {
                    textEl.setAttribute('font-weight', 'bold');
                }
                if (conn.labelItalic) {
                    textEl.setAttribute('font-style', 'italic');
                }
                
                const textPathEl = document.createElementNS('http://www.w3.org/2000/svg', 'textPath');
                textPathEl.setAttribute('href', `#${textPathId}`);
                textPathEl.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', `#${textPathId}`);
                textPathEl.setAttribute('startOffset', '50%');
                textPathEl.textContent = lineText;
                
                textEl.appendChild(textPathEl);
                connectionsGroup.appendChild(textEl);
            });
        }
    });
}

function getConnectionPoints(nodeA, nodeB) {
    const cA = { x: nodeA.x + nodeA.width / 2, y: nodeA.y + nodeA.height / 2 };
    const cB = { x: nodeB.x + nodeB.width / 2, y: nodeB.y + nodeB.height / 2 };
    
    let startX, startY, endX, endY;
    const dx = cB.x - cA.x;
    const dy = cB.y - cA.y;
    
    const arrowOffset = 8; // Offset so arrowhead doesn't get covered by note box
    
    if (Math.abs(dx) > Math.abs(dy)) {
        // Horizontal connection
        if (dx > 0) {
            startX = nodeA.x + nodeA.width;
            startY = cA.y;
            endX = nodeB.x - arrowOffset;
            endY = cB.y;
        } else {
            startX = nodeA.x;
            startY = cA.y;
            endX = nodeB.x + nodeB.width + arrowOffset;
            endY = cB.y;
        }
    } else {
        // Vertical connection
        if (dy > 0) {
            startX = cA.x;
            startY = nodeA.y + nodeA.height;
            endX = cB.x;
            endY = nodeB.y - arrowOffset;
        } else {
            startX = cA.x;
            startY = nodeA.y;
            endX = cB.x;
            endY = nodeB.y + nodeB.height + arrowOffset;
        }
    }
    
    return { startX, startY, endX, endY };
}

function getBezierPath(startX, startY, endX, endY) {
    const dx = Math.abs(endX - startX);
    const dy = Math.abs(endY - startY);
    const offset = Math.max(30, Math.min(dx * 0.5, 150));
    
    if (Math.abs(endX - startX) > Math.abs(endY - startY)) {
        const cp1x = startX + (endX > startX ? offset : -offset);
        const cp1y = startY;
        const cp2x = endX + (endX > startX ? -offset : offset);
        const cp2y = endY;
        return `M ${startX} ${startY} C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${endX} ${endY}`;
    } else {
        const cp1x = startX;
        const cp1y = startY + (endY > startY ? offset : -offset);
        const cp2x = endX;
        const cp2y = endY + (endY > startY ? -offset : offset);
        return `M ${startX} ${startY} C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${endX} ${endY}`;
    }
}

// --- Selection Logic ---
function selectElement(id, append = false) {
    selectedConnectionId = null; // Clear connection selection
    
    if (append) {
        const idx = selectedElementIds.indexOf(id);
        if (idx > -1) {
            selectedElementIds.splice(idx, 1); // Toggle off if already selected
        } else {
            selectedElementIds.push(id);
        }
    } else {
        selectedElementIds = [id];
    }
    
    syncDOM();
    updateSidebar();
}

function selectConnection(id) {
    selectedElementIds = []; // Clear element selection
    selectedConnectionId = id;
    isTypingLineLabel = false; // Reset typing session flag
    lastConnectionClickTime = 0;
    lastConnectionClickId = null;
    syncDOM();
    updateSidebar();
    
    // Auto focus the label input to support Korean IME and instant typing!
    setTimeout(() => {
        if (inputLineLabel) {
            inputLineLabel.focus();
            inputLineLabel.select();
        }
    }, 50);
}

function deselectAll() {
    if (selectedElementIds.length === 0 && selectedConnectionId === null) return;
    selectedElementIds = [];
    selectedConnectionId = null;
    isTypingLineLabel = false; // Reset typing session flag
    syncDOM();
    updateSidebar();
}

// --- Multi-Select Marquee Logic ---
function startMarqueeSelection(clientX, clientY) {
    dragStartMouse = { x: clientX, y: clientY }; // Initialize start coordinates to fix marquee offset bug!
    const canvasPos = clientToCanvas(clientX, clientY);
    dragMode = 'marquee';
    marqueeStartCanvas = canvasPos;
    
    selectionMarquee.style.display = 'block';
    updateMarqueeDOM(clientX, clientY, clientX, clientY);
}

function updateMarqueeDOM(x1, y1, x2, y2) {
    const left = Math.min(x1, x2);
    const top = Math.min(y1, y2);
    const width = Math.abs(x1 - x2);
    const height = Math.abs(y1 - y2);
    
    selectionMarquee.style.left = left + 'px';
    selectionMarquee.style.top = top + 'px';
    selectionMarquee.style.width = width + 'px';
    selectionMarquee.style.height = height + 'px';
    
    // Style selection box based on drag direction (CAD-style Window vs. Crossing selection)
    const isLeftToRight = x2 >= x1;
    if (isLeftToRight) {
        selectionMarquee.style.borderStyle = 'solid';
        selectionMarquee.style.borderColor = 'var(--selection-border)';
        selectionMarquee.style.backgroundColor = 'var(--selection-box)'; // Translucent blue/indigo
    } else {
        selectionMarquee.style.borderStyle = 'dashed';
        selectionMarquee.style.borderColor = '#10b981'; // Translucent green border
        selectionMarquee.style.backgroundColor = 'rgba(16, 185, 129, 0.15)'; // Translucent green background
    }
}

function completeMarqueeSelection(clientX, clientY, isAppend = false) {
    selectionMarquee.style.display = 'none';
    const canvasEndPos = clientToCanvas(clientX, clientY);
    
    const x1 = Math.min(marqueeStartCanvas.x, canvasEndPos.x);
    const y1 = Math.min(marqueeStartCanvas.y, canvasEndPos.y);
    const x2 = Math.max(marqueeStartCanvas.x, canvasEndPos.x);
    const y2 = Math.max(marqueeStartCanvas.y, canvasEndPos.y);
    
    // Select all nodes & groups fully or partially inside marquee depending on drag direction
    const matchedIds = [];
    const isLeftToRight = canvasEndPos.x >= marqueeStartCanvas.x;
    
    nodes.forEach(n => {
        if (isLeftToRight) {
            // Left-to-Right: Fully inside the boundary only
            if (n.x >= x1 && n.x + n.width <= x2 && n.y >= y1 && n.y + n.height <= y2) {
                matchedIds.push(n.id);
            }
        } else {
            // Right-to-Left: Partially inside (overlapping)
            if (n.x + n.width >= x1 && n.x <= x2 && n.y + n.height >= y1 && n.y <= y2) {
                matchedIds.push(n.id);
            }
        }
    });
    
    groups.forEach(g => {
        if (isLeftToRight) {
            // Left-to-Right: Fully inside the boundary only
            if (g.x >= x1 && g.x + g.width <= x2 && g.y >= y1 && g.y + g.height <= y2) {
                matchedIds.push(g.id);
            }
        } else {
            // Right-to-Left: Partially inside (overlapping)
            if (g.x + g.width >= x1 && g.x <= x2 && g.y + g.height >= y1 && g.y <= y2) {
                matchedIds.push(g.id);
            }
        }
    });
    
    if (isAppend) {
        // Merge without duplicates
        const currentSet = new Set(selectedElementIds);
        matchedIds.forEach(id => currentSet.add(id));
        selectedElementIds = Array.from(currentSet);
    } else {
        selectedElementIds = matchedIds;
    }
    
    syncDOM();
    updateSidebar();
}

// --- Canvas Interaction Event Handlers ---
function setupCanvasEvents() {
    // 1. Double Click on Canvas: Add Node
    canvasContainer.addEventListener('dblclick', (e) => {
        if (e.target === canvasContainer || e.target === canvasGrid || e.target === canvasViewport || e.target.id === 'svg-connections-layer') {
            const canvasPos = clientToCanvas(e.clientX, e.clientY);
            addNode(canvasPos.x, canvasPos.y);
        }
    });
    
    // 2. Mouse Down
    canvasContainer.addEventListener('mousedown', (e) => {
        // Space + Left Click OR Middle Click starts Canvas Pan
        if ((e.button === 0 && isSpacePressed) || e.button === 1) {
            dragMode = 'pan';
            dragStartMouse = { x: e.clientX, y: e.clientY };
            dragStartPan = { ...pan };
            e.preventDefault();
            return;
        }
        
        // Left click drag on canvas background starts Marquee selection (no Shift modifier required, matches Scapple UX)
        if (e.button === 0 && (e.target === canvasContainer || e.target === canvasGrid || e.target === canvasViewport || e.target.id === 'svg-connections-layer')) {
            if (!e.ctrlKey && !e.shiftKey) {
                deselectAll();
            }
            startMarqueeSelection(e.clientX, e.clientY);
            e.preventDefault();
        }
    });
    
    // 3. Mouse Move
    window.addEventListener('mousemove', (e) => {
        if (!dragMode) return;
        
        if (dragMode === 'maybe-connect-or-select') {
            const dist = Math.hypot(e.clientX - dragStartMouse.x, e.clientY - dragStartMouse.y);
            if (dist > 5) {
                dragMode = 'connect';
                connectionDragStyle = 'dotted-no-arrow';
                tempConnectionStartId = maybeConnectStartId;
                if (tempConnectionLine) tempConnectionLine.style.display = '';
                
                // Initialize line position
                const startNode = nodes.find(n => n.id === tempConnectionStartId);
                if (startNode) {
                    const startLocal = {
                        x: startNode.x + startNode.width,
                        y: startNode.y + startNode.height / 2
                    };
                    const endLocal = clientToCanvas(e.clientX, e.clientY);
                    if (tempConnectionLine) {
                        tempConnectionLine.setAttribute('d', `M ${startLocal.x} ${startLocal.y} L ${endLocal.x} ${endLocal.y}`);
                    }
                }
            }
            return;
        }
        
        if (dragMode === 'pan') {
            const dx = e.clientX - dragStartMouse.x;
            const dy = e.clientY - dragStartMouse.y;
            pan.x = dragStartPan.x + dx;
            pan.y = dragStartPan.y + dy;
            updateViewportTransform();
        } 
        
        else if (dragMode === 'drag-element') {
            const currentCanvasPos = clientToCanvas(e.clientX, e.clientY);
            const startCanvasPos = clientToCanvas(dragStartMouse.x, dragStartMouse.y);
            const dx = currentCanvasPos.x - startCanvasPos.x;
            const dy = currentCanvasPos.y - startCanvasPos.y;
            
            // Map of element moves to check boundary behavior
            let snapOffset = { x: 0, y: 0 };
            
            // 1. Restore all nodes to their original positions before applying drag offsets
            nodes.forEach(n => {
                const startPos = dragStartAllNodesPos[n.id];
                if (startPos) {
                    n.x = startPos.x;
                    n.y = startPos.y;
                }
            });
            
            selectedElementIds.forEach(id => {
                const startPos = dragStartElementPos[id];
                if (!startPos) return;
                
                let targetX = startPos.x + dx;
                let targetY = startPos.y + dy;
                
                if (gridSnapping) {
                    targetX = Math.round(targetX / GRID_SIZE) * GRID_SIZE;
                    targetY = Math.round(targetY / GRID_SIZE) * GRID_SIZE;
                }
                
                // Move nodes
                const node = nodes.find(n => n.id === id);
                if (node) {
                    node.x = targetX;
                    node.y = targetY;
                }
                
                // Move groups
                const group = groups.find(g => g.id === id);
                if (group) {
                    const groupTotalDx = targetX - startPos.x;
                    const groupTotalDy = targetY - startPos.y;
                    
                    group.x = targetX;
                    group.y = targetY;
                    
                    // Scapple Special Group Move behavior: drag nodes inside too!
                    if (group.behavior === 'move-contents' && !isGroupCtrlDrag) {
                        nodes.forEach(n => {
                            const startNodePos = dragStartAllNodesPos[n.id];
                            // Only drag notes that started inside this group box and are not explicitly selected/dragged separately
                            if (startNodePos && !selectedElementIds.includes(n.id) && isNodeInGroup(startNodePos, startPos)) {
                                n.x = startNodePos.x + groupTotalDx;
                                n.y = startNodePos.y + groupTotalDy;
                                if (gridSnapping) {
                                    n.x = Math.round(n.x / GRID_SIZE) * GRID_SIZE;
                                    n.y = Math.round(n.y / GRID_SIZE) * GRID_SIZE;
                                }
                            }
                        });
                    }
                }
            });
            resolveCollisions();
            syncDOM();
        } 
        
        else if (dragMode === 'resize') {
            const currentCanvasPos = clientToCanvas(e.clientX, e.clientY);
            const startPos = dragStartElementPos[activeResizerId];
            if (startPos) {
                let newW = Math.max(100, currentCanvasPos.x - startPos.x);
                let newH = Math.max(40, currentCanvasPos.y - startPos.y);
                
                if (gridSnapping) {
                    newW = Math.round(newW / GRID_SIZE) * GRID_SIZE;
                    newH = Math.round(newH / GRID_SIZE) * GRID_SIZE;
                }
                
                if (activeResizerType === 'node') {
                    const node = nodes.find(n => n.id === activeResizerId);
                    if (node) {
                        node.isResized = true;
                        if (node.imageSrc) {
                            const ratio = node.imageAspectRatio || (node.width / node.height);
                            node.width = newW;
                            node.height = newW / ratio;
                        } else {
                            node.width = newW;
                            node.height = newH;
                        }
                    }
                } else if (activeResizerType === 'group') {
                    const group = groups.find(g => g.id === activeResizerId);
                    if (group) {
                        group.width = newW;
                        group.height = newH;
                    }
                }
                syncDOM();
            }
        } 
        
        else if (dragMode === 'connect') {
            // Draw temporary connection line from node center/edge to cursor
            const startNode = nodes.find(n => n.id === tempConnectionStartId);
            if (startNode) {
                const startLocal = {
                    x: startNode.x + startNode.width,
                    y: startNode.y + startNode.height / 2
                };
                const endLocal = clientToCanvas(e.clientX, e.clientY);
                tempConnectionLine.setAttribute('d', `M ${startLocal.x} ${startLocal.y} L ${endLocal.x} ${endLocal.y}`);
            }
        } 
        
        else if (dragMode === 'marquee') {
            updateMarqueeDOM(
                dragStartMouse.x, 
                dragStartMouse.y, 
                e.clientX, 
                e.clientY
            );
        }
        
        else if (dragMode === 'drag-print-frame') {
            const currentCanvasPos = clientToCanvas(e.clientX, e.clientY);
            const startCanvasPos = clientToCanvas(dragStartMouse.x, dragStartMouse.y);
            const dx = currentCanvasPos.x - startCanvasPos.x;
            const dy = currentCanvasPos.y - startCanvasPos.y;
            
            const startPos = dragStartElementPos['print-frame'];
            if (startPos) {
                let targetX = startPos.x + dx;
                let targetY = startPos.y + dy;
                
                if (gridSnapping) {
                    targetX = Math.round(targetX / GRID_SIZE) * GRID_SIZE;
                    targetY = Math.round(targetY / GRID_SIZE) * GRID_SIZE;
                }
                
                printFrame.x = targetX;
                printFrame.y = targetY;
                
                updatePrintFrameDOM();
            }
        }
        
        else if (dragMode === 'resize-print-frame') {
            const currentCanvasPos = clientToCanvas(e.clientX, e.clientY);
            const startPos = dragStartElementPos['print-frame'];
            if (startPos) {
                let newW = Math.max(200, currentCanvasPos.x - startPos.x);
                let newH = newW / 1.41421356;
                
                printFrame.width = newW;
                printFrame.height = newH;
                
                updatePrintFrameDOM();
            }
        }
    });
    
    // 4. Mouse Up
    window.addEventListener('mouseup', (e) => {
        if (!dragMode) return;
        
        if (dragMode === 'drag-element' || dragMode === 'resize') {
            if (dragMode === 'drag-element') {
                resolveCollisions();
                syncDOM();
            }
            // Save final positions to history
            saveHistory();
            saveToLocalStorage();
            saveToFirestore();
        } 
        
        else if (dragMode === 'maybe-connect-or-select') {
            // Revert to normal toggle selection since the drag threshold wasn't met (it was a click)
            selectElement(maybeConnectStartId, true);
        }
        
        else if (dragMode === 'connect') {
            if (tempConnectionLine) tempConnectionLine.style.display = 'none';
            
            // Detect if released over another node
            const hoverEl = document.elementFromPoint(e.clientX, e.clientY);
            const targetNodeEl = hoverEl ? hoverEl.closest('.mind-node') : null;
            
            if (targetNodeEl) {
                if (targetNodeEl.id !== tempConnectionStartId) {
                    toggleOrCreateConnection(tempConnectionStartId, targetNodeEl.id, connectionDragStyle);
                } else {
                    showToast("Cannot connect a note to itself", "danger");
                }
            } else {
                showToast("No note detected at drop location", "danger");
            }
        } 
        
        else if (dragMode === 'marquee') {
            completeMarqueeSelection(e.clientX, e.clientY, e.ctrlKey || e.shiftKey);
        }
        
        dragMode = null;
        isGroupCtrlDrag = false;
    });
    
    // 5. Mouse Wheel Zoom
    canvasContainer.addEventListener('wheel', (e) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.15 : 0.85;
        zoomAt(e.clientX, e.clientY, factor);
    });
}

function handleElementMouseDown(e, element, type) {
    if (e.button !== 0) return; // Only drag with left click
    if (e.target.classList.contains('node-port') || e.target.classList.contains('resize-handle') || e.target.contentEditable === "true") return;
    
    e.stopPropagation();
    e.preventDefault(); // Prevents browser native text drag & scroll
    
    isGroupCtrlDrag = false;
    
    // Ctrl + Left click on node: could be toggle selection or connection drag
    if (e.ctrlKey && type === 'node') {
        dragMode = 'maybe-connect-or-select';
        maybeConnectStartId = element.id;
        dragStartMouse = { x: e.clientX, y: e.clientY };
        return;
    }
    
    if (e.ctrlKey && type === 'group') {
        isGroupCtrlDrag = true;
    }
    
    // Alt + Left Drag Note starts Connection Line
    if (e.altKey && type === 'node') {
        connectionDragStyle = 'default';
        startConnectionDrag(element.id);
        return;
    }
    
    // If element is not already in selection, replace selection (unless Ctrl is held)
    const isSelected = selectedElementIds.includes(element.id);
    if (e.ctrlKey) {
        selectElement(element.id, true); // This will toggle selection correctly in a single place without double-push bugs!
        // If it was toggled off, we shouldn't drag it
        if (!selectedElementIds.includes(element.id)) {
            dragMode = null;
            return;
        }
    } else {
        if (!isSelected) {
            // Normal click replaces selection
            selectedElementIds = [element.id];
            selectElement(element.id, false);
        }
    }
    
    dragMode = 'drag-element';
    dragStartMouse = { x: e.clientX, y: e.clientY };
    
    // Capture starting positions of ALL nodes in the workspace for temporary displacement
    dragStartAllNodesPos = {};
    nodes.forEach(n => {
        dragStartAllNodesPos[n.id] = { x: n.x, y: n.y, width: n.width, height: n.height };
    });
    
    // Capture start positions for all selected elements
    dragStartElementPos = {};
    selectedElementIds.forEach(id => {
        const n = nodes.find(x => x.id === id);
        if (n) dragStartElementPos[id] = { x: n.x, y: n.y, width: n.width, height: n.height };
        
        const g = groups.find(x => x.id === id);
        if (g) dragStartElementPos[id] = { x: g.x, y: g.y, width: g.width, height: g.height };
    });
    
    // For group box Scapple drag behavior, capture start position of all nodes in case they move
    if (!isGroupCtrlDrag) {
        groups.forEach(g => {
            if (selectedElementIds.includes(g.id) && g.behavior === 'move-contents') {
                nodes.forEach(n => {
                    if (!selectedElementIds.includes(n.id) && isNodeInGroup(n, g)) {
                        dragStartElementPos[n.id] = { x: n.x, y: n.y };
                    }
                });
            }
        });
    }
}

function handlePortMouseDown(e, nodeId) {
    e.stopPropagation();
    e.preventDefault();
    connectionDragStyle = 'default';
    startConnectionDrag(nodeId);
}

function startConnectionDrag(nodeId) {
    dragMode = 'connect';
    tempConnectionStartId = nodeId;
    tempConnectionLine.style.display = ''; // Resets inline display: none so default SVG rendering applies
}

function handleResizerMouseDown(e, id, type) {
    e.stopPropagation();
    e.preventDefault();
    
    dragMode = 'resize';
    activeResizerId = id;
    activeResizerType = type;
    
    dragStartMouse = { x: e.clientX, y: e.clientY };
    dragStartElementPos = {};
    
    const elem = (type === 'node') ? nodes.find(n => n.id === id) : groups.find(g => g.id === id);
    if (elem) {
        dragStartElementPos[id] = { x: elem.x, y: elem.y, width: elem.width, height: elem.height };
    }
}

// Is node inside or overlapping the group/shape bounds? (Magnet behavior)
function isNodeInGroup(node, group) {
    return (
        node.x < group.x + group.width &&
        node.x + node.width > group.x &&
        node.y < group.y + group.height &&
        node.y + node.height > group.y
    );
}

// Collisions & Overlap Avoidance
function resolveCollisions() {
    const maxIterations = 8;
    let overlapFound = true;
    let iteration = 0;
    
    const fixedNodeIds = new Set(
        dragMode === 'drag-element' 
            ? Object.keys(dragStartElementPos) 
            : selectedElementIds
    );
    const buffer = 8; // Small safety margin between notes
    
    while (overlapFound && iteration < maxIterations) {
        overlapFound = false;
        iteration++;
        
        for (let i = 0; i < nodes.length; i++) {
            const nodeA = nodes[i];
            
            for (let j = 0; j < nodes.length; j++) {
                if (i === j) continue;
                const nodeB = nodes[j];
                
                // If both nodes are being dragged together, they shouldn't push each other
                if (fixedNodeIds.has(nodeA.id) && fixedNodeIds.has(nodeB.id)) continue;
                
                if (isOverlapping(nodeA, nodeB, buffer)) {
                    overlapFound = true;
                    
                    let nodeToPush = nodeB;
                    let staticNode = nodeA;
                    
                    if (fixedNodeIds.has(nodeB.id)) {
                        nodeToPush = nodeA;
                        staticNode = nodeB;
                    }
                    
                    const centerA = { x: staticNode.x + staticNode.width / 2, y: staticNode.y + staticNode.height / 2 };
                    const centerB = { x: nodeToPush.x + nodeToPush.width / 2, y: nodeToPush.y + nodeToPush.height / 2 };
                    
                    const overlapX1 = staticNode.x + staticNode.width + buffer - nodeToPush.x;
                    const overlapX2 = nodeToPush.x + nodeToPush.width + buffer - staticNode.x;
                    const overlapX = Math.min(overlapX1, overlapX2);
                    
                    const overlapY1 = staticNode.y + staticNode.height + buffer - nodeToPush.y;
                    const overlapY2 = nodeToPush.y + nodeToPush.height + buffer - staticNode.y;
                    const overlapY = Math.min(overlapY1, overlapY2);
                    
                    // Push in the direction of minimal overlap
                    if (overlapX < overlapY) {
                        if (centerB.x > centerA.x) {
                            nodeToPush.x += overlapX;
                        } else {
                            nodeToPush.x -= overlapX;
                        }
                    } else {
                        if (centerB.y > centerA.y) {
                            nodeToPush.y += overlapY;
                        } else {
                            nodeToPush.y -= overlapY;
                        }
                    }
                    
                    if (gridSnapping) {
                        nodeToPush.x = Math.round(nodeToPush.x / GRID_SIZE) * GRID_SIZE;
                        nodeToPush.y = Math.round(nodeToPush.y / GRID_SIZE) * GRID_SIZE;
                    }
                }
            }
        }
        
        // Stage 2: Node-to-Group collision resolution
        if (!isGroupCtrlDrag) {
            groups.forEach(group => {
                // Only push nodes if this group is currently being dragged by the user
                if (!dragStartElementPos[group.id]) return;
                
                const startGroup = dragStartElementPos[group.id];
                
                nodes.forEach(node => {
                    if (fixedNodeIds.has(node.id)) return;
                    
                    // Get starting position of the node
                    const startNode = dragStartAllNodesPos[node.id];
                    
                    // If they were already overlapping at the start of the drag, do not push
                    if (startNode && startGroup) {
                        if (isOverlapping(startNode, startGroup)) {
                            return; // Was already inside/overlapping, ignore
                        }
                    }
                    
                    // Check if node overlaps group box now
                    if (
                        node.x < group.x + group.width &&
                        node.x + node.width > group.x &&
                        node.y < group.y + group.height &&
                        node.y + node.height > group.y
                    ) {
                        overlapFound = true;
                        
                        const distLeft = (node.x + node.width) - group.x;
                        const distRight = (group.x + group.width) - node.x;
                        const distUp = (node.y + node.height) - group.y;
                        const distDown = (group.y + group.height) - node.y;
                        
                        const minDist = Math.min(distLeft, distRight, distUp, distDown);
                        
                        if (minDist === distLeft) {
                            node.x = group.x - node.width - buffer;
                        } else if (minDist === distRight) {
                            node.x = group.x + group.width + buffer;
                        } else if (minDist === distUp) {
                            node.y = group.y - node.height - buffer;
                        } else {
                            node.y = group.y + group.height + buffer;
                        }
                        
                        if (gridSnapping) {
                            node.x = Math.round(node.x / GRID_SIZE) * GRID_SIZE;
                            node.y = Math.round(node.y / GRID_SIZE) * GRID_SIZE;
                        }
                    }
                });
            });
        }
    }
}

function isOverlapping(rect1, rect2, buffer = 0) {
    return (
        rect1.x < rect2.x + rect2.width + buffer &&
        rect1.x + rect1.width + buffer > rect2.x &&
        rect1.y < rect2.y + rect2.height + buffer &&
        rect1.y + rect1.height + buffer > rect2.y
    );
}

// --- Header Toolbar Events ---
function setupToolbarEvents() {
    document.getElementById('btn-add-note').addEventListener('click', () => {
        const center = clientToCanvas(window.innerWidth / 2, window.innerHeight / 2);
        addNode(center.x, center.y, "Double click to write");
    });
    
    document.getElementById('btn-add-group').addEventListener('click', () => {
        const center = clientToCanvas(window.innerWidth / 2, window.innerHeight / 2);
        addGroup(center.x, center.y);
    });
    
    document.getElementById('btn-zoom-in').addEventListener('click', () => {
        zoomAt(window.innerWidth / 2, window.innerHeight / 2, 1.2);
    });
    
    document.getElementById('btn-zoom-out').addEventListener('click', () => {
        zoomAt(window.innerWidth / 2, window.innerHeight / 2, 0.8);
    });
    
    document.getElementById('btn-zoom-reset').addEventListener('click', () => {
        resetZoom(true);
    });
    
    document.getElementById('zoom-indicator').addEventListener('dblclick', () => {
        zoom = 1.0;
        centerCanvas();
    });
    
    const btnToggleGrid = document.getElementById('btn-toggle-grid');
    btnToggleGrid.addEventListener('click', () => {
        gridSnapping = !gridSnapping;
        btnToggleGrid.classList.toggle('active', gridSnapping);
        showToast(`Grid Snapping: ${gridSnapping ? 'ON' : 'OFF'}`, 'success');
    });
    
    const styleSelect = document.getElementById('canvas-style-select');
    styleSelect.addEventListener('change', (e) => {
        applyBoardStyle(e.target.value);
    });
    
    document.getElementById('btn-undo').addEventListener('click', undo);
    document.getElementById('btn-redo').addEventListener('click', redo);
    
    document.getElementById('btn-theme-toggle').addEventListener('click', toggleTheme);
    document.getElementById('btn-save').addEventListener('click', () => {
        if (saveModal) {
            saveModal.style.display = 'flex';
            if (inputSaveProjectName) {
                inputSaveProjectName.value = currentProjectName;
                inputSaveProjectName.focus();
                inputSaveProjectName.select();
            }
        }
    });
    document.getElementById('btn-pdf').addEventListener('click', exportToPDF);
    
    const btnToggleSidebar = document.getElementById('btn-toggle-sidebar');
    if (btnToggleSidebar) {
        btnToggleSidebar.addEventListener('click', () => {
            formatSidebar.classList.toggle('open');
            updateSidebar();
        });
    }

    const btnTogglePrintFrame = document.getElementById('btn-toggle-print-frame');
    btnTogglePrintFrame.addEventListener('click', () => {
        printFrame.active = !printFrame.active;
        btnTogglePrintFrame.classList.toggle('active', printFrame.active);
        
        if (printFrame.active) {
            initializePrintFrameToFitAll();
            showToast("Print Frame active: Drag corners to resize (A3 Aspect)", "success");
        } else {
            showToast("Print Frame hidden", "success");
        }
        syncDOM();
    });
    
    // File Load Trigger
    const fileInput = document.getElementById('file-input');
    document.getElementById('btn-load').addEventListener('click', () => {
        if (loadModal) {
            loadModal.style.display = 'flex';
            renderRecentProjectsList();
        }
    });
    fileInput.addEventListener('change', importFromFile);
    
    // New Project Button
    const btnNew = document.getElementById('btn-new');
    if (btnNew) {
        btnNew.addEventListener('click', () => {
            if (confirm("새 프로젝트를 생성하시겠습니까? 저장되지 않은 변경 사항은 모두 유실됩니다.")) {
                saveHistory();
                nodes = [];
                connections = [];
                groups = [];
                selectedElementIds = [];
                selectedConnectionId = null;
                currentProjectName = "Untitled Project";
                if (projectNameBadge) {
                    projectNameBadge.innerText = currentProjectName;
                }
                centerCanvas();
                syncDOM();
                updateSidebar();
                saveToLocalStorage();
                saveToFirestore();
                showToast("새 프로젝트가 생성되었습니다.", "success");
            }
        });
    }
    
    document.getElementById('btn-clear').addEventListener('click', () => {
        if (confirm("Are you sure you want to clear the canvas? All unsaved work will be lost.")) {
            saveHistory();
            nodes = [];
            connections = [];
            groups = [];
            selectedElementIds = [];
            selectedConnectionId = null;
            syncDOM();
            updateSidebar();
            saveToLocalStorage();
            saveToFirestore();
            showToast("Canvas cleared", "success");
        }
    });
}

function resetZoom(showNotifications = true) {
    if (nodes.length === 0 && groups.length === 0) {
        zoom = 1.0;
        const rect = canvasContainer.getBoundingClientRect();
        pan = { x: rect.width / 2, y: rect.height / 2 };
        updateViewportTransform();
        if (showNotifications) showToast("View centered", "success");
        return;
    }
    
    // Find bounds of all nodes and groups
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    
    const all = [...nodes, ...groups];
    all.forEach(el => {
        minX = Math.min(minX, el.x);
        maxX = Math.max(maxX, el.x + el.width);
        minY = Math.min(minY, el.y);
        maxY = Math.max(maxY, el.y + el.height);
    });
    
    const w = maxX - minX;
    const h = maxY - minY;
    const padding = 100;
    
    const containerRect = canvasContainer.getBoundingClientRect();
    const zoomX = (containerRect.width - padding * 2) / w;
    const zoomY = (containerRect.height - padding * 2) / h;
    
    zoom = Math.max(0.3, Math.min(Math.min(zoomX, zoomY), 1.5));
    
    pan.x = (containerRect.width - w * zoom) / 2 - minX * zoom;
    pan.y = (containerRect.height - h * zoom) / 2 - minY * zoom;
    
    updateViewportTransform();
    if (showNotifications) showToast("Fit view to elements", "success");
}

function prepareForPrint() {
    let targetX, targetY, targetW, targetH;
    
    if (printFrame.active) {
        targetX = printFrame.x;
        targetY = printFrame.y;
        targetW = printFrame.width;
        targetH = printFrame.height;
    } else {
        // Find bounds of all elements
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        const all = [...nodes, ...groups];
        if (all.length === 0) {
            minX = -400; maxX = 400; minY = -300; maxY = 300;
        } else {
            all.forEach(el => {
                minX = Math.min(minX, el.x);
                maxX = Math.max(maxX, el.x + el.width);
                minY = Math.min(minY, el.y);
                maxY = Math.max(maxY, el.y + el.height);
            });
        }
        
        const padding = 50; // pixels padding
        targetX = minX - padding;
        targetY = minY - padding;
        targetW = (maxX - minX) + padding * 2;
        targetH = (maxY - minY) + padding * 2;
    }
    
    // Fit into 1414 x 1000 canvas
    const printW = 1414;
    const printH = 1000;
    
    const scaleX = printW / targetW;
    const scaleY = printH / targetH;
    const printZoom = Math.min(scaleX, scaleY);
    
    const printPan = {
        x: (printW - targetW * printZoom) / 2 - targetX * printZoom,
        y: (printH - targetH * printZoom) / 2 - targetY * printZoom
    };
    
    return { zoom: printZoom, pan: printPan };
}

function exportToPDF() {
    deselectAll();
    formatSidebar.classList.remove('open');
    
    const originalZoom = zoom;
    const originalPan = { ...pan };
    
    const printTransform = prepareForPrint();
    zoom = printTransform.zoom;
    pan = printTransform.pan;
    updateViewportTransform();
    
    setTimeout(() => {
        window.print();
        zoom = originalZoom;
        pan = originalPan;
        updateViewportTransform();
        showToast("PDF Export completed", "success");
    }, 250);
}

// --- Formatting Sidebar Logic ---
function setupSidebarEvents() {
    document.getElementById('btn-close-sidebar').addEventListener('click', () => {
        formatSidebar.classList.remove('open');
    });
    
    // Text Formatting Actions
    document.getElementById('btn-font-dec').addEventListener('click', () => adjustFontSize(-1));
    document.getElementById('btn-font-inc').addEventListener('click', () => adjustFontSize(1));
    
    document.getElementById('btn-style-bold').addEventListener('click', () => toggleTextProp('isBold'));
    document.getElementById('btn-style-italic').addEventListener('click', () => toggleTextProp('isItalic'));
    document.getElementById('btn-style-underline').addEventListener('click', () => toggleTextProp('isUnderline'));
    document.getElementById('btn-style-strike').addEventListener('click', () => toggleTextProp('isStrike'));
    
    document.getElementById('btn-align-left').addEventListener('click', () => setTextAlignment('left'));
    document.getElementById('btn-align-center').addEventListener('click', () => setTextAlignment('center'));
    document.getElementById('btn-align-right').addEventListener('click', () => setTextAlignment('right'));
    
    inputTextColor.addEventListener('input', (e) => {
        updateSelectedProperties({ textColor: e.target.value });
        e.target.nextElementSibling.innerText = e.target.value;
    });
    inputTextColor.addEventListener('change', () => saveHistory());

    if (inputWordWrap) {
        inputWordWrap.addEventListener('change', (e) => {
            saveHistory();
            updateSelectedProperties({ wordWrapStyle: e.target.value });
        });
    }
    
    // Appearance Actions
    inputBgColor.addEventListener('input', (e) => {
        updateSelectedProperties({ bgColor: e.target.value });
        e.target.nextElementSibling.innerText = e.target.value;
    });
    inputBgColor.addEventListener('change', () => saveHistory());
    
    inputBgOpacity.addEventListener('input', (e) => {
        const val = parseInt(e.target.value);
        opacityValue.innerText = val + '%';
        updateSelectedProperties({ opacity: val });
    });
    inputBgOpacity.addEventListener('change', () => saveHistory());
    
    inputBorderStyle.addEventListener('change', (e) => {
        saveHistory();
        updateSelectedProperties({ borderStyle: e.target.value });
    });
    
    document.getElementById('btn-border-dec').addEventListener('click', () => adjustBorderWidth(-1));
    document.getElementById('btn-border-inc').addEventListener('click', () => adjustBorderWidth(1));
    
    inputBorderColor.addEventListener('input', (e) => {
        updateSelectedProperties({ borderColor: e.target.value });
        e.target.nextElementSibling.innerText = e.target.value;
    });
    inputBorderColor.addEventListener('change', () => saveHistory());
    
    inputShadow.addEventListener('change', (e) => {
        saveHistory();
        updateSelectedProperties({ shadow: e.target.checked });
    });
    
    inputGroupBehavior.addEventListener('change', (e) => {
        saveHistory();
        updateSelectedProperties({ behavior: e.target.value });
    });
    
    // Box Style Dropdown
    inputBoxStyle.addEventListener('change', (e) => {
        saveHistory();
        updateSelectedProperties({ boxStyle: e.target.value });
    });
    
    // Sticky Note Presets
    const stickyPresets = document.querySelectorAll('.sticky-preset-btn');
    stickyPresets.forEach(btn => {
        btn.addEventListener('click', () => {
            const bg = btn.getAttribute('data-bg');
            const border = btn.getAttribute('data-border');
            const text = btn.getAttribute('data-text');
            
            const props = {
                bgColor: bg,
                borderColor: border,
                textColor: text,
                boxStyle: 'sticky',
                borderStyle: 'solid',
                borderWidth: 1,
                shadow: true,
                opacity: 95
            };
            
            if (selectedElementIds.length === 0) {
                Object.assign(defaultNodeStyle, props);
                saveToLocalStorage();
                saveToFirestore();
            } else {
                saveHistory();
                updateSelectedProperties(props);
            }
            
            // Sync Color values in Sidebar UI
            inputBgColor.value = bg;
            inputBgColor.nextElementSibling.innerText = bg;
            inputBorderColor.value = border;
            inputBorderColor.nextElementSibling.innerText = border;
            inputTextColor.value = text;
            inputTextColor.nextElementSibling.innerText = text;
            inputBoxStyle.value = 'sticky';
            inputBorderStyle.value = 'solid';
            inputBorderWidth.value = 1;
            inputShadow.checked = true;
            inputBgOpacity.value = 95;
            opacityValue.innerText = '95%';
        });
    });
    
    // Apply Scapple Note Style Presets
    const scappleStyleBtns = document.querySelectorAll('.scapple-style-btn');
    scappleStyleBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            const styleName = btn.getAttribute('data-style');
            let props = {};
            
            if (styleName === 'default') {
                props = {
                    bgColor: 'transparent',
                    borderColor: 'transparent',
                    borderStyle: 'none',
                    borderWidth: 0,
                    textColor: theme === 'dark' ? '#f3f4f6' : '#1f2937',
                    boxStyle: 'normal',
                    fontSize: 14,
                    isBold: false,
                    isItalic: false,
                    isUnderline: false,
                    isStrike: false,
                    shadow: false
                };
            } else if (styleName === 'blue-bubble') {
                props = {
                    bgColor: '#e0f2fe',
                    borderColor: '#0284c7',
                    borderStyle: 'solid',
                    borderWidth: 1.5,
                    textColor: '#0369a1',
                    boxStyle: 'normal',
                    shadow: false
                };
            } else if (styleName === 'brown-bubble') {
                props = {
                    bgColor: '#fdf8f6',
                    borderColor: '#8c6239',
                    borderStyle: 'solid',
                    borderWidth: 1.5,
                    textColor: '#5c3f21',
                    boxStyle: 'normal',
                    shadow: false
                };
            } else if (styleName === 'green-bubble') {
                props = {
                    bgColor: '#f0fdf4',
                    borderColor: '#16a34a',
                    borderStyle: 'solid',
                    borderWidth: 1.5,
                    textColor: '#166534',
                    boxStyle: 'normal',
                    shadow: false
                };
            } else if (styleName === 'pink-bubble') {
                props = {
                    bgColor: '#fdf2f8',
                    borderColor: '#db2777',
                    borderStyle: 'solid',
                    borderWidth: 1.5,
                    textColor: '#9d174d',
                    boxStyle: 'normal',
                    shadow: false
                };
            } else if (styleName === 'red-text') {
                props = {
                    bgColor: 'transparent',
                    borderColor: 'transparent',
                    borderStyle: 'none',
                    borderWidth: 0,
                    textColor: '#ef4444',
                    boxStyle: 'normal',
                    shadow: false
                };
            } else if (styleName === 'title-text') {
                props = {
                    bgColor: 'transparent',
                    borderColor: 'transparent',
                    borderStyle: 'none',
                    borderWidth: 0,
                    textColor: theme === 'dark' ? '#f3f4f6' : '#1f2937',
                    boxStyle: 'normal',
                    fontSize: 24,
                    isBold: true,
                    shadow: false
                };
            } else if (styleName === 'yellow-bubble') {
                props = {
                    bgColor: '#fefce8',
                    borderColor: '#ca8a04',
                    borderStyle: 'solid',
                    borderWidth: 1.5,
                    textColor: '#854d0e',
                    boxStyle: 'normal',
                    shadow: false
                };
            }
            
            if (selectedElementIds.length === 0) {
                // Apply preset to default node style
                Object.assign(defaultNodeStyle, props);
                saveToLocalStorage();
                saveToFirestore();
                
                // Update UI fields
                inputBgColor.value = defaultNodeStyle.bgColor === 'transparent' ? '#ffffff' : defaultNodeStyle.bgColor;
                inputBgColor.nextElementSibling.innerText = defaultNodeStyle.bgColor;
                inputBorderColor.value = defaultNodeStyle.borderColor === 'transparent' ? '#4f5660' : defaultNodeStyle.borderColor;
                inputBorderColor.nextElementSibling.innerText = defaultNodeStyle.borderColor;
                inputTextColor.value = defaultNodeStyle.textColor;
                inputTextColor.nextElementSibling.innerText = defaultNodeStyle.textColor;
                inputBoxStyle.value = defaultNodeStyle.boxStyle || 'normal';
                inputBorderStyle.value = defaultNodeStyle.borderStyle || 'none';
                inputBorderWidth.value = defaultNodeStyle.borderWidth || 0;
                inputShadow.checked = defaultNodeStyle.shadow || false;
                inputFontSize.value = defaultNodeStyle.fontSize || 14;
                
                document.getElementById('btn-style-bold').classList.toggle('active', defaultNodeStyle.isBold || false);
                document.getElementById('btn-style-italic').classList.toggle('active', defaultNodeStyle.isItalic || false);
                document.getElementById('btn-style-underline').classList.toggle('active', defaultNodeStyle.isUnderline || false);
                document.getElementById('btn-style-strike').classList.toggle('active', defaultNodeStyle.isStrike || false);
            } else {
                saveHistory();
                updateSelectedProperties(props);
                
                // Sync values in Sidebar UI
                const target = nodes.find(n => selectedElementIds.includes(n.id)) || groups.find(g => selectedElementIds.includes(g.id));
                if (target) {
                    inputBgColor.value = target.bgColor === 'transparent' ? '#ffffff' : target.bgColor;
                    inputBgColor.nextElementSibling.innerText = target.bgColor;
                    inputBorderColor.value = target.borderColor === 'transparent' ? '#4f5660' : target.borderColor;
                    inputBorderColor.nextElementSibling.innerText = target.borderColor;
                    inputTextColor.value = target.textColor;
                    inputTextColor.nextElementSibling.innerText = target.textColor;
                    inputBoxStyle.value = target.boxStyle || 'normal';
                    inputBorderStyle.value = target.borderStyle || 'none';
                    inputBorderWidth.value = target.borderWidth || 0;
                    inputShadow.checked = target.shadow || false;
                    if (target.type === 'node') {
                        inputFontSize.value = target.fontSize;
                        document.getElementById('btn-style-bold').classList.toggle('active', target.isBold);
                        document.getElementById('btn-style-italic').classList.toggle('active', target.isItalic);
                        document.getElementById('btn-style-underline').classList.toggle('active', target.isUnderline);
                        document.getElementById('btn-style-strike').classList.toggle('active', target.isStrike);
                    }
                }
            }
        });
    });

    // Align Arrange Actions
    document.getElementById('btn-align-elements-left').addEventListener('click', () => alignSelected('left'));
    document.getElementById('btn-align-elements-center').addEventListener('click', () => alignSelected('center-h'));
    document.getElementById('btn-align-elements-right').addEventListener('click', () => alignSelected('right'));
    document.getElementById('btn-align-elements-top').addEventListener('click', () => alignSelected('top'));
    document.getElementById('btn-align-elements-middle').addEventListener('click', () => alignSelected('center-v'));
    document.getElementById('btn-align-elements-bottom').addEventListener('click', () => alignSelected('bottom'));

    // Connection line preset buttons
    const linePresetBtns = document.querySelectorAll('.line-preset-btn');
    linePresetBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            const style = btn.getAttribute('data-style');
            const arrow = btn.getAttribute('data-arrow') === 'true';
            const color = btn.getAttribute('data-color');
            
            if (selectedConnectionId) {
                saveHistory();
                const conn = connections.find(c => c.id === selectedConnectionId);
                if (conn) {
                    conn.lineStyle = style;
                    conn.arrow = arrow;
                    conn.color = color;
                    syncDOM();
                    saveToLocalStorage();
                    saveToFirestore();
                }
            } else {
                defaultLineStyle.lineStyle = style;
                defaultLineStyle.arrow = arrow;
                defaultLineStyle.color = color || '';
                saveToLocalStorage();
                saveToFirestore();
            }
            
            // Sync UI
            inputLineStyle.value = style;
            inputLineArrow.checked = arrow;
            inputLineColor.value = color || '#4f5660';
            inputLineColor.nextElementSibling.innerText = color || '#4f5660';
        });
    });

    // Connection Line formatting actions
    inputLineStyle.addEventListener('change', (e) => {
        if (selectedConnectionId) {
            saveHistory();
            const conn = connections.find(c => c.id === selectedConnectionId);
            if (conn) {
                conn.lineStyle = e.target.value;
                syncDOM();
                saveToLocalStorage();
                saveToFirestore();
            }
        } else {
            defaultLineStyle.lineStyle = e.target.value;
            saveToLocalStorage();
            saveToFirestore();
        }
    });
    
    inputLineType.addEventListener('change', (e) => {
        if (selectedConnectionId) {
            saveHistory();
            const conn = connections.find(c => c.id === selectedConnectionId);
            if (conn) {
                conn.lineType = e.target.value;
                syncDOM();
                saveToLocalStorage();
                saveToFirestore();
            }
        } else {
            defaultLineStyle.lineType = e.target.value;
            saveToLocalStorage();
            saveToFirestore();
        }
    });
    
    inputLineArrow.addEventListener('change', (e) => {
        if (selectedConnectionId) {
            saveHistory();
            const conn = connections.find(c => c.id === selectedConnectionId);
            if (conn) {
                conn.arrow = e.target.checked;
                syncDOM();
                saveToLocalStorage();
                saveToFirestore();
            }
        } else {
            defaultLineStyle.arrow = e.target.checked;
            saveToLocalStorage();
            saveToFirestore();
        }
    });
    
    inputLineColor.addEventListener('input', (e) => {
        if (selectedConnectionId) {
            const conn = connections.find(c => c.id === selectedConnectionId);
            if (conn) {
                conn.color = e.target.value;
                e.target.nextElementSibling.innerText = e.target.value;
                syncDOM();
            }
        } else {
            defaultLineStyle.color = e.target.value;
            e.target.nextElementSibling.innerText = e.target.value;
        }
    });
    inputLineColor.addEventListener('change', () => {
        if (selectedConnectionId) {
            saveHistory();
            saveToLocalStorage();
            saveToFirestore();
        } else {
            saveToLocalStorage();
            saveToFirestore();
        }
    });

    // Connection Line Label text actions
    inputLineLabel.addEventListener('input', (e) => {
        if (selectedConnectionId) {
            const conn = connections.find(c => c.id === selectedConnectionId);
            if (conn) {
                conn.label = e.target.value;
                syncDOM();
            }
        } else {
            defaultLineStyle.label = e.target.value;
        }
    });
    inputLineLabel.addEventListener('change', () => {
        if (selectedConnectionId) {
            saveHistory();
            saveToLocalStorage();
            saveToFirestore();
        } else {
            saveToLocalStorage();
            saveToFirestore();
        }
    });

    document.getElementById('btn-line-label-size-dec').addEventListener('click', () => adjustLineLabelSize(-1));
    document.getElementById('btn-line-label-size-inc').addEventListener('click', () => adjustLineLabelSize(1));

    inputLineLabelColor.addEventListener('input', (e) => {
        if (selectedConnectionId) {
            const conn = connections.find(c => c.id === selectedConnectionId);
            if (conn) {
                conn.labelColor = e.target.value;
                e.target.nextElementSibling.innerText = e.target.value;
                syncDOM();
            }
        } else {
            defaultLineStyle.labelColor = e.target.value;
            e.target.nextElementSibling.innerText = e.target.value;
        }
    });
    inputLineLabelColor.addEventListener('change', () => {
        if (selectedConnectionId) {
            saveHistory();
            saveToLocalStorage();
            saveToFirestore();
        } else {
            saveToLocalStorage();
            saveToFirestore();
        }
    });

    btnLineLabelBold.addEventListener('click', () => toggleLineLabelProp('labelBold'));
    btnLineLabelItalic.addEventListener('click', () => toggleLineLabelProp('labelItalic'));
}

function adjustLineLabelSize(delta) {
    if (selectedConnectionId) {
        saveHistory();
        const conn = connections.find(c => c.id === selectedConnectionId);
        if (conn) {
            conn.labelSize = Math.max(8, Math.min((conn.labelSize || 12) + delta, 48));
            inputLineLabelSize.value = conn.labelSize;
            syncDOM();
            saveToLocalStorage();
            saveToFirestore();
        }
    } else {
        defaultLineStyle.labelSize = Math.max(8, Math.min((defaultLineStyle.labelSize || 12) + delta, 48));
        inputLineLabelSize.value = defaultLineStyle.labelSize;
        saveToLocalStorage();
        saveToFirestore();
    }
}

function toggleLineLabelProp(prop) {
    if (selectedConnectionId) {
        saveHistory();
        const conn = connections.find(c => c.id === selectedConnectionId);
        if (conn) {
            conn[prop] = !conn[prop];
            const basePropName = prop.replace('label', '').toLowerCase(); // "bold" or "italic"
            const btn = document.getElementById(`btn-line-label-${basePropName}`);
            if (btn) btn.classList.toggle('active', conn[prop]);
            syncDOM();
            saveToLocalStorage();
            saveToFirestore();
        }
    } else {
        defaultLineStyle[prop] = !defaultLineStyle[prop];
        const basePropName = prop.replace('label', '').toLowerCase();
        const btn = document.getElementById(`btn-line-label-${basePropName}`);
        if (btn) btn.classList.toggle('active', defaultLineStyle[prop]);
        saveToLocalStorage();
        saveToFirestore();
    }
}

function updateSidebar() {
    const hint = document.querySelector('.sidebar-selection-hint');
    const defaultLabel = document.querySelector('.sidebar-default-settings-label');
    const txtSection = document.getElementById('style-group-text');
    const appSection = document.getElementById('style-group-appearance');
    const presetsSection = document.getElementById('style-group-presets');
    const alignSection = document.getElementById('alignment-group-actions');
    
    // Hide line style section by default
    if (lineSection) lineSection.style.display = 'none';
    if (defaultLabel) defaultLabel.style.display = 'none';
    
    // Sync toolbar Format button active state
    const btnToggleSidebar = document.getElementById('btn-toggle-sidebar');
    if (btnToggleSidebar && formatSidebar) {
        btnToggleSidebar.classList.toggle('active', formatSidebar.classList.contains('open'));
    }
    
    if (selectedElementIds.length === 0) {
        if (selectedConnectionId) {
            // Connection line formatting mode
            if (hint) hint.style.display = 'none';
            if (txtSection) txtSection.style.display = 'none';
            if (appSection) appSection.style.display = 'none';
            if (presetsSection) presetsSection.style.display = 'none';
            if (alignSection) alignSection.style.display = 'none';
            if (lineSection) lineSection.style.display = 'flex';
            if (formatSidebar) formatSidebar.classList.add('open');
            if (btnToggleSidebar) btnToggleSidebar.classList.add('active');
            
            const conn = connections.find(c => c.id === selectedConnectionId);
            if (conn) {
                if (inputLineType) inputLineType.value = conn.lineType || 'straight';
                if (inputLineStyle) inputLineStyle.value = conn.lineStyle || 'solid';
                if (inputLineArrow) inputLineArrow.checked = conn.arrow !== false;
                if (inputLineColor) {
                    inputLineColor.value = conn.color || '#4f5660';
                    if (inputLineColor.nextElementSibling) {
                        inputLineColor.nextElementSibling.innerText = conn.color || '#4f5660';
                    }
                }
                if (inputLineLabel) inputLineLabel.value = conn.label || '';
                if (inputLineLabelSize) inputLineLabelSize.value = conn.labelSize || 12;
                if (inputLineLabelColor) {
                    inputLineLabelColor.value = conn.labelColor || '#cbd5e1';
                    if (inputLineLabelColor.nextElementSibling) {
                        inputLineLabelColor.nextElementSibling.innerText = conn.labelColor || '#cbd5e1';
                    }
                }
                if (btnLineLabelBold) btnLineLabelBold.classList.toggle('active', !!conn.labelBold);
                if (btnLineLabelItalic) btnLineLabelItalic.classList.toggle('active', !!conn.labelItalic);
            }
            return;
        }
        
        if (formatSidebar && formatSidebar.classList.contains('open')) {
            if (hint) hint.style.display = 'none';
            if (defaultLabel) defaultLabel.style.display = 'flex'; // Styled as flex now
            
            if (txtSection) txtSection.style.display = 'flex';
            if (appSection) appSection.style.display = 'flex';
            if (presetsSection) presetsSection.style.display = 'block';
            if (lineSection) lineSection.style.display = 'flex';
            if (alignSection) alignSection.style.display = 'none';
            if (groupBehaviorRow) groupBehaviorRow.style.display = 'none'; // Node defaults only
            
            // Bind values from defaultNodeStyle
            if (inputBgColor) {
                inputBgColor.value = defaultNodeStyle.bgColor === 'transparent' ? '#ffffff' : defaultNodeStyle.bgColor;
                if (inputBgColor.nextElementSibling) {
                    inputBgColor.nextElementSibling.innerText = defaultNodeStyle.bgColor;
                }
            }
            if (inputBorderColor) {
                inputBorderColor.value = defaultNodeStyle.borderColor === 'transparent' ? '#4f5660' : defaultNodeStyle.borderColor;
                if (inputBorderColor.nextElementSibling) {
                    inputBorderColor.nextElementSibling.innerText = defaultNodeStyle.borderColor;
                }
            }
            if (inputBorderStyle) inputBorderStyle.value = defaultNodeStyle.borderStyle || 'none';
            if (inputBorderWidth) inputBorderWidth.value = defaultNodeStyle.borderWidth || 0;
            if (inputShadow) inputShadow.checked = defaultNodeStyle.shadow || false;
            if (inputBoxStyle) inputBoxStyle.value = defaultNodeStyle.boxStyle || 'normal';
            
            if (inputFontSize) inputFontSize.value = defaultNodeStyle.fontSize || 14;
            if (inputTextColor) {
                inputTextColor.value = defaultNodeStyle.textColor || '#1f2937';
                if (inputTextColor.nextElementSibling) {
                    inputTextColor.nextElementSibling.innerText = defaultNodeStyle.textColor || '#1f2937';
                }
            }
            if (inputWordWrap) {
                inputWordWrap.value = defaultNodeStyle.wordWrapStyle || 'word';
            }
            
            // Toggle buttons state
            const btnStyleBold = document.getElementById('btn-style-bold');
            const btnStyleItalic = document.getElementById('btn-style-italic');
            const btnStyleUnderline = document.getElementById('btn-style-underline');
            const btnStyleStrike = document.getElementById('btn-style-strike');
            if (btnStyleBold) btnStyleBold.classList.toggle('active', defaultNodeStyle.isBold || false);
            if (btnStyleItalic) btnStyleItalic.classList.toggle('active', defaultNodeStyle.isItalic || false);
            if (btnStyleUnderline) btnStyleUnderline.classList.toggle('active', defaultNodeStyle.isUnderline || false);
            if (btnStyleStrike) btnStyleStrike.classList.toggle('active', defaultNodeStyle.isStrike || false);
            
            const btnAlignLeft = document.getElementById('btn-align-left');
            const btnAlignCenter = document.getElementById('btn-align-center');
            const btnAlignRight = document.getElementById('btn-align-right');
            if (btnAlignLeft) btnAlignLeft.classList.toggle('active', defaultNodeStyle.align === 'left');
            if (btnAlignCenter) btnAlignCenter.classList.toggle('active', defaultNodeStyle.align === 'center');
            if (btnAlignRight) btnAlignRight.classList.toggle('active', defaultNodeStyle.align === 'right');
            
            // Bind values from defaultLineStyle
            if (inputLineType) inputLineType.value = defaultLineStyle.lineType || 'straight';
            if (inputLineStyle) inputLineStyle.value = defaultLineStyle.lineStyle || 'dashed';
            if (inputLineArrow) inputLineArrow.checked = defaultLineStyle.arrow !== false;
            if (inputLineColor) {
                inputLineColor.value = defaultLineStyle.color || '#4f5660';
                if (inputLineColor.nextElementSibling) {
                    inputLineColor.nextElementSibling.innerText = defaultLineStyle.color || '#4f5660';
                }
            }
            
            if (inputLineLabel) inputLineLabel.value = defaultLineStyle.label || '';
            if (inputLineLabelSize) inputLineLabelSize.value = defaultLineStyle.labelSize || 12;
            if (inputLineLabelColor) {
                inputLineLabelColor.value = defaultLineStyle.labelColor || '#cbd5e1';
                if (inputLineLabelColor.nextElementSibling) {
                    inputLineLabelColor.nextElementSibling.innerText = defaultLineStyle.labelColor || '#cbd5e1';
                }
            }
            if (btnLineLabelBold) btnLineLabelBold.classList.toggle('active', !!defaultLineStyle.labelBold);
            if (btnLineLabelItalic) btnLineLabelItalic.classList.toggle('active', !!defaultLineStyle.labelItalic);
        } else {
            if (hint) hint.style.display = 'block';
            if (txtSection) txtSection.style.display = 'none';
            if (appSection) appSection.style.display = 'none';
            if (presetsSection) presetsSection.style.display = 'none';
            if (alignSection) alignSection.style.display = 'none';
        }
        return;
    }
    
    if (hint) hint.style.display = 'none';
    if (formatSidebar) formatSidebar.classList.add('open');
    if (btnToggleSidebar) btnToggleSidebar.classList.add('active');
    
    // Check selection mix
    const selectedNodes = nodes.filter(n => selectedElementIds.includes(n.id));
    const selectedGroups = groups.filter(g => selectedElementIds.includes(g.id));
    
    // Toggle relevant formatting groups
    if (selectedNodes.length > 0) {
        if (txtSection) txtSection.style.display = 'flex';
        if (presetsSection) presetsSection.style.display = 'block';
        if (groupBehaviorRow) groupBehaviorRow.style.display = 'none';
    } else {
        if (txtSection) txtSection.style.display = 'none';
        if (presetsSection) presetsSection.style.display = 'none';
    }
    
    if (selectedGroups.length > 0) {
        if (groupBehaviorRow) groupBehaviorRow.style.display = 'flex';
    }
    
    if (appSection) appSection.style.display = 'flex';
    
    // Multi-alignment only when multiple are selected
    if (selectedElementIds.length > 1) {
        if (alignSection) alignSection.style.display = 'block';
    } else {
        if (alignSection) alignSection.style.display = 'none';
    }
    
    // Bind values from first selected element to UI
    const target = selectedNodes[0] || selectedGroups[0];
    if (target) {
        if (inputBgColor) {
            inputBgColor.value = target.bgColor === 'transparent' ? '#ffffff' : target.bgColor;
            if (inputBgColor.nextElementSibling) {
                inputBgColor.nextElementSibling.innerText = target.bgColor;
            }
        }
        if (inputBorderColor) {
            inputBorderColor.value = target.borderColor === 'transparent' ? '#4f5660' : target.borderColor;
            if (inputBorderColor.nextElementSibling) {
                inputBorderColor.nextElementSibling.innerText = target.borderColor;
            }
        }
        if (inputBorderStyle) inputBorderStyle.value = target.borderStyle;
        if (inputBorderWidth) inputBorderWidth.value = target.borderWidth;
        if (inputShadow) inputShadow.checked = target.shadow;
        if (inputBoxStyle) inputBoxStyle.value = target.boxStyle || 'normal';
        
        if (target.type === 'node') {
            if (inputFontSize) inputFontSize.value = target.fontSize;
            if (inputTextColor) {
                inputTextColor.value = target.textColor;
                if (inputTextColor.nextElementSibling) {
                    inputTextColor.nextElementSibling.innerText = target.textColor;
                }
            }
            if (inputWordWrap) {
                inputWordWrap.value = target.wordWrapStyle || 'word';
            }
            
            // Toggle buttons state
            const btnStyleBold = document.getElementById('btn-style-bold');
            const btnStyleItalic = document.getElementById('btn-style-italic');
            const btnStyleUnderline = document.getElementById('btn-style-underline');
            const btnStyleStrike = document.getElementById('btn-style-strike');
            if (btnStyleBold) btnStyleBold.classList.toggle('active', target.isBold);
            if (btnStyleItalic) btnStyleItalic.classList.toggle('active', target.isItalic);
            if (btnStyleUnderline) btnStyleUnderline.classList.toggle('active', target.isUnderline);
            if (btnStyleStrike) btnStyleStrike.classList.toggle('active', target.isStrike);
            
            const btnAlignLeft = document.getElementById('btn-align-left');
            const btnAlignCenter = document.getElementById('btn-align-center');
            const btnAlignRight = document.getElementById('btn-align-right');
            if (btnAlignLeft) btnAlignLeft.classList.toggle('active', target.align === 'left');
            if (btnAlignCenter) btnAlignCenter.classList.toggle('active', target.align === 'center');
            if (btnAlignRight) btnAlignRight.classList.toggle('active', target.align === 'right');
        } else if (target.type === 'group') {
            if (inputBgOpacity) inputBgOpacity.value = target.opacity;
            if (opacityValue) opacityValue.innerText = target.opacity + '%';
            if (inputGroupBehavior) inputGroupBehavior.value = target.behavior;
        }
    }
}

function updateSelectedProperties(props) {
    if (selectedElementIds.length === 0) {
        Object.assign(defaultNodeStyle, props);
        saveToLocalStorage();
        saveToFirestore();
        return;
    }
    selectedElementIds.forEach(id => {
        const node = nodes.find(n => n.id === id);
        if (node) Object.assign(node, props);
        
        const gp = groups.find(g => g.id === id);
        if (gp) Object.assign(gp, props);
    });
    syncDOM();
    saveToLocalStorage();
    saveToFirestore();
}

function adjustFontSize(delta) {
    if (selectedElementIds.length === 0) {
        defaultNodeStyle.fontSize = Math.max(8, Math.min((defaultNodeStyle.fontSize || 14) + delta, 60));
        inputFontSize.value = defaultNodeStyle.fontSize;
        saveToLocalStorage();
        saveToFirestore();
        return;
    }
    saveHistory();
    selectedElementIds.forEach(id => {
        const node = nodes.find(n => n.id === id);
        if (node) {
            node.fontSize = Math.max(8, Math.min(node.fontSize + delta, 60));
            inputFontSize.value = node.fontSize;
        }
    });
    syncDOM();
    saveToLocalStorage();
    saveToFirestore();
}

function adjustBorderWidth(delta) {
    if (selectedElementIds.length === 0) {
        defaultNodeStyle.borderWidth = Math.max(0, Math.min((defaultNodeStyle.borderWidth || 0) + delta, 15));
        inputBorderWidth.value = defaultNodeStyle.borderWidth;
        saveToLocalStorage();
        saveToFirestore();
        return;
    }
    saveHistory();
    selectedElementIds.forEach(id => {
        const elem = nodes.find(n => n.id === id) || groups.find(g => g.id === id);
        if (elem) {
            elem.borderWidth = Math.max(0, Math.min(elem.borderWidth + delta, 15));
            inputBorderWidth.value = elem.borderWidth;
        }
    });
    syncDOM();
    saveToLocalStorage();
    saveToFirestore();
}

function toggleTextProp(prop) {
    if (selectedElementIds.length === 0) {
        defaultNodeStyle[prop] = !defaultNodeStyle[prop];
        const btnId = `btn-style-${prop.replace('is', '').toLowerCase()}`;
        const btn = document.getElementById(btnId);
        if (btn) btn.classList.toggle('active', defaultNodeStyle[prop]);
        saveToLocalStorage();
        saveToFirestore();
        return;
    }
    saveHistory();
    selectedElementIds.forEach(id => {
        const node = nodes.find(n => n.id === id);
        if (node) {
            node[prop] = !node[prop];
            const btnId = `btn-style-${prop.replace('is', '').toLowerCase()}`;
            const btn = document.getElementById(btnId);
            if (btn) btn.classList.toggle('active', node[prop]);
        }
    });
    syncDOM();
    saveToLocalStorage();
    saveToFirestore();
}

function setTextAlignment(alignMode) {
    if (selectedElementIds.length === 0) {
        defaultNodeStyle.align = alignMode;
        
        document.getElementById('btn-align-left').classList.toggle('active', alignMode === 'left');
        document.getElementById('btn-align-center').classList.toggle('active', alignMode === 'center');
        document.getElementById('btn-align-right').classList.toggle('active', alignMode === 'right');
        
        saveToLocalStorage();
        saveToFirestore();
        return;
    }
    saveHistory();
    selectedElementIds.forEach(id => {
        const node = nodes.find(n => n.id === id);
        if (node) node.align = alignMode;
    });
    
    document.getElementById('btn-align-left').classList.toggle('active', alignMode === 'left');
    document.getElementById('btn-align-center').classList.toggle('active', alignMode === 'center');
    document.getElementById('btn-align-right').classList.toggle('active', alignMode === 'right');
    
    syncDOM();
    saveToLocalStorage();
    saveToFirestore();
}

// --- Align & Distribute Multi Elements ---
function alignSelected(alignment) {
    if (selectedElementIds.length < 2) return;
    
    saveHistory();
    
    const selectedNodes = nodes.filter(n => selectedElementIds.includes(n.id));
    const selectedGroups = groups.filter(g => selectedElementIds.includes(g.id));
    const all = [...selectedNodes, ...selectedGroups];
    
    // Bounds check
    let minX = Math.min(...all.map(e => e.x));
    let maxX = Math.max(...all.map(e => e.x + e.width));
    let minY = Math.min(...all.map(e => e.y));
    let maxY = Math.max(...all.map(e => e.y + e.height));
    
    all.forEach(e => {
        if (alignment === 'left') {
            e.x = minX;
        } else if (alignment === 'right') {
            e.x = maxX - e.width;
        } else if (alignment === 'center-h') {
            const center = minX + (maxX - minX) / 2;
            e.x = center - e.width / 2;
        } else if (alignment === 'top') {
            e.y = minY;
        } else if (alignment === 'bottom') {
            e.y = maxY - e.height;
        } else if (alignment === 'center-v') {
            const center = minY + (maxY - minY) / 2;
            e.y = center - e.height / 2;
        }
        
        if (gridSnapping) {
            e.x = Math.round(e.x / GRID_SIZE) * GRID_SIZE;
            e.y = Math.round(e.y / GRID_SIZE) * GRID_SIZE;
        }
    });
    
    syncDOM();
    saveToLocalStorage();
    saveToFirestore();
    showToast("Elements aligned", "success");
}

// --- Global Key Handlers ---
function setupGlobalKeyboardEvents() {
    window.addEventListener('keydown', (e) => {
        // Stop global keys when typing inside editable fields
        if (e.target.contentEditable === "true" || e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') {
            return;
        }
        
        // Handle direct typing on selected connections
        if (selectedConnectionId) {
            const conn = connections.find(c => c.id === selectedConnectionId);
            if (conn) {
                if (e.key === 'Backspace') {
                    if (!isTypingLineLabel) {
                        saveHistory();
                        isTypingLineLabel = true;
                    }
                    conn.label = (conn.label || '').slice(0, -1);
                    syncDOM();
                    updateSidebar();
                    saveToLocalStorage();
                    saveToFirestore();
                    e.preventDefault();
                    return;
                } else if (e.key === 'Enter') {
                    if (!isTypingLineLabel) {
                        saveHistory();
                        isTypingLineLabel = true;
                    }
                    conn.label = (conn.label || '') + '\n';
                    syncDOM();
                    updateSidebar();
                    saveToLocalStorage();
                    saveToFirestore();
                    e.preventDefault();
                    return;
                } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
                    if (!isTypingLineLabel) {
                        saveHistory();
                        isTypingLineLabel = true;
                    }
                    conn.label = (conn.label || '') + e.key;
                    syncDOM();
                    updateSidebar();
                    saveToLocalStorage();
                    saveToFirestore();
                    e.preventDefault();
                    return;
                }
            }
        }
        
        // Track spacebar for canvas panning
        if (e.key === ' ' || e.code === 'Space') {
            isSpacePressed = true;
            document.getElementById('canvas-container').style.cursor = 'grab';
            e.preventDefault();
        }
        
        // Delete or Backspace -> Delete selected elements
        if (e.key === 'Delete' || e.key === 'Backspace') {
            deleteSelectedElements();
            e.preventDefault();
        }
        
        // Undo: Ctrl + Z
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
            undo();
            e.preventDefault();
        }
        
        // Redo: Ctrl + Y
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
            redo();
            e.preventDefault();
        }
        
        // Copy: Ctrl + C
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
            copySelection();
            e.preventDefault();
        }
        
        // Paste: Ctrl + V
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
            pasteSelection();
            e.preventDefault();
        }
        
        // Save File: Ctrl + S
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
            if (saveModal) {
                saveModal.style.display = 'flex';
                if (inputSaveProjectName) {
                    inputSaveProjectName.value = currentProjectName;
                    inputSaveProjectName.focus();
                    inputSaveProjectName.select();
                }
            }
            e.preventDefault();
        }
        
        // Open File: Ctrl + O
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
            if (loadModal) {
                loadModal.style.display = 'flex';
                renderRecentProjectsList();
            }
            e.preventDefault();
        }
        
        // Reset Zoom / Fit view: Ctrl + 0
        if ((e.ctrlKey || e.metaKey) && e.key === '0') {
            resetZoom(true);
            e.preventDefault();
        }
        
        // Select All: Ctrl + A
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
            selectedElementIds = [...nodes.map(n => n.id), ...groups.map(g => g.id)];
            syncDOM();
            updateSidebar();
            e.preventDefault();
        }
        
        // Deselect / Escape close
        if (e.key === 'Escape') {
            deselectAll();
            document.getElementById('help-modal').style.display = 'none';
            if (saveModal) saveModal.style.display = 'none';
            if (loadModal) loadModal.style.display = 'none';
        }
    });
    
    window.addEventListener('keyup', (e) => {
        if (e.key === ' ' || e.code === 'Space') {
            isSpacePressed = false;
            document.getElementById('canvas-container').style.cursor = 'grab';
        }
    });
}

// --- Style Palette Drag & Drop & Collapse Events ---
function setupPaletteEvents() {
    const palette = document.getElementById('style-palette');
    const toggleBtn = document.getElementById('btn-toggle-palette');
    
    if (toggleBtn && palette) {
        toggleBtn.addEventListener('click', () => {
            palette.classList.toggle('collapsed');
            toggleBtn.innerText = palette.classList.contains('collapsed') ? '▶' : '◀';
        });
    }
    
    // Bind dragstart to palette items
    const items = document.querySelectorAll('.palette-item');
    items.forEach(item => {
        item.addEventListener('dragstart', (e) => {
            const type = item.getAttribute('data-type');
            const style = item.getAttribute('data-style');
            e.dataTransfer.setData('text/plain', `${type}:${style}`);
            e.dataTransfer.effectAllowed = 'copy';
        });
    });
    
    // Bind dragover and drop on canvas container
    if (canvasContainer) {
        canvasContainer.addEventListener('dragover', (e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
        });
        
        canvasContainer.addEventListener('drop', (e) => {
            e.preventDefault();
            const data = e.dataTransfer.getData('text/plain');
            if (data && (data.includes('preset:') || data.includes('sticky:'))) {
                const parts = data.split(':');
                if (parts.length === 2) {
                    const type = parts[0];
                    const styleId = parts[1];
                    const canvasPos = clientToCanvas(e.clientX, e.clientY);
                    createNoteFromPalette(canvasPos.x, canvasPos.y, type, styleId);
                }
            }
        });
    }
}

// --- Shortcuts Modal Help ---
function setupShortcutModalEvents() {
    const modal = document.getElementById('help-modal');
    
    document.getElementById('btn-help').addEventListener('click', () => {
        modal.style.display = 'flex';
    });
    
    document.getElementById('btn-close-help').addEventListener('click', () => {
        modal.style.display = 'none';
    });
    
    document.getElementById('btn-close-help-ok').addEventListener('click', () => {
        modal.style.display = 'none';
    });
    
    modal.addEventListener('click', (e) => {
        if (e.target === modal) {
            modal.style.display = 'none';
        }
    });
}

// --- Undo & Redo History System ---
function saveHistory() {
    redoStack = []; // Clear redo on action
    
    if (undoStack.length >= 40) {
        undoStack.shift();
    }
    
    const snapshot = JSON.stringify({
        nodes: nodes,
        connections: connections,
        groups: groups
    });
    
    undoStack.push(snapshot);
    updateUndoRedoButtons();
}

function undo() {
    if (undoStack.length === 0) return;
    
    const snapshot = JSON.stringify({
        nodes: nodes,
        connections: connections,
        groups: groups
    });
    redoStack.push(snapshot);
    
    const prevState = JSON.parse(undoStack.pop());
    nodes = prevState.nodes;
    connections = prevState.connections;
    groups = prevState.groups;
    
    selectedElementIds = [];
    selectedConnectionId = null;
    
    syncDOM();
    updateSidebar();
    updateUndoRedoButtons();
    saveToLocalStorage();
    saveToFirestore();
    showToast("Undo completed", "success");
}

function redo() {
    if (redoStack.length === 0) return;
    
    const snapshot = JSON.stringify({
        nodes: nodes,
        connections: connections,
        groups: groups
    });
    undoStack.push(snapshot);
    
    const nextState = JSON.parse(redoStack.pop());
    nodes = nextState.nodes;
    connections = nextState.connections;
    groups = nextState.groups;
    
    selectedElementIds = [];
    selectedConnectionId = null;
    
    syncDOM();
    updateSidebar();
    updateUndoRedoButtons();
    saveToLocalStorage();
    saveToFirestore();
    showToast("Redo completed", "success");
}

function updateUndoRedoButtons() {
    document.getElementById('btn-undo').disabled = (undoStack.length === 0);
    document.getElementById('btn-redo').disabled = (redoStack.length === 0);
}

// --- Import / Export Local File Systems ---
function exportToFile(customName) {
    const data = {
        app: "antigravity-mindmap",
        version: "1.0",
        nodes: nodes,
        connections: connections,
        groups: groups,
        zoom: zoom,
        pan: pan,
        defaultNodeStyle: defaultNodeStyle,
        defaultLineStyle: defaultLineStyle,
        projectName: customName || currentProjectName
    };
    
    const str = JSON.stringify(data, null, 2);
    const blob = new Blob([str], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    
    const a = document.createElement('a');
    a.href = url;
    a.download = `${customName || currentProjectName}.json`;
    a.click();
    
    URL.revokeObjectURL(url);
    showToast("Map file downloaded successfully", "success");
}

function importFromFile(e) {
    const file = e.target.files[0];
    if (!file) return;
    
    // Determine project name from file name (strip extension)
    const nameWithoutExt = file.name.replace(/\.[^/.]+$/, "");
    
    const reader = new FileReader();
    reader.onload = function(event) {
        try {
            const data = JSON.parse(event.target.result);
            if (!data.nodes || !data.connections || !data.groups) {
                throw new Error("Invalid map file format");
            }
            
            saveHistory();
            
            nodes = data.nodes || [];
            nodes.forEach(n => {
                if (n.isResized === undefined) n.isResized = (n.width !== 150 || n.height !== 48);
                if (n.wordWrapStyle === undefined) n.wordWrapStyle = 'word';
            });
            connections = data.connections || [];
            groups = data.groups || [];
            
            if (data.zoom) zoom = data.zoom;
            if (data.pan) pan = data.pan;
            
            if (data.defaultNodeStyle) defaultNodeStyle = data.defaultNodeStyle;
            if (data.defaultLineStyle) defaultLineStyle = data.defaultLineStyle;
            
            currentProjectName = data.projectName || nameWithoutExt;
            if (projectNameBadge) {
                projectNameBadge.innerText = currentProjectName;
            }
            
            selectedElementIds = [];
            selectedConnectionId = null;
            
            syncDOM();
            updateSidebar();
            updateViewportTransform();
            saveToLocalStorage();
            saveToFirestore();
            showToast("Map loaded successfully!", "success");
        } catch (err) {
            showToast("Failed to parse file: Invalid Format", "danger");
            console.error(err);
        }
    };
    reader.readAsText(file);
    
    // Reset input value to allow re-uploading same file
    e.target.value = '';
}

// --- Auto-Save to LocalStorage ---
function saveToLocalStorage() {
    const data = {
        nodes: nodes,
        connections: connections,
        groups: groups,
        zoom: zoom,
        pan: pan,
        currentProjectName: currentProjectName
    };
    localStorage.setItem('antigravity_mindmap_data', JSON.stringify(data));
    
    const defaults = {
        node: defaultNodeStyle,
        line: defaultLineStyle
    };
    localStorage.setItem('antigravity_mindmap_defaults', JSON.stringify(defaults));
}

function loadFromLocalStorage() {
    try {
        const raw = localStorage.getItem('antigravity_mindmap_data');
        if (raw) {
            const data = JSON.parse(raw);
            nodes = data.nodes || [];
            nodes.forEach(n => {
                if (n.isResized === undefined) n.isResized = (n.width !== 150 || n.height !== 48);
                if (n.wordWrapStyle === undefined) n.wordWrapStyle = 'word';
            });
            connections = data.connections || [];
            groups = data.groups || [];
            if (data.zoom) zoom = data.zoom;
            if (data.pan) pan = data.pan;
            if (data.currentProjectName) {
                currentProjectName = data.currentProjectName;
            }
        }
        if (projectNameBadge) {
            projectNameBadge.innerText = currentProjectName;
        }
        
        const rawDefaults = localStorage.getItem('antigravity_mindmap_defaults');
        if (rawDefaults) {
            const defaults = JSON.parse(rawDefaults);
            if (defaults.node) defaultNodeStyle = defaults.node;
            if (defaults.line) defaultLineStyle = defaults.line;
        } else {
            // Dynamically assign default text color based on loaded theme
            defaultNodeStyle.textColor = theme === 'dark' ? '#f3f4f6' : '#1f2937';
        }
    } catch (e) {
        console.error("Failed to load map data from LocalStorage:", e);
    }
}

import { doc, setDoc, getDoc } from "firebase/firestore"; // 필요한 함수 불러오기

async function saveToFirestore() {
    const data = {
        nodes, connections, groups, zoom, pan,
        currentProjectName, defaultNodeStyle, defaultLineStyle,
        updatedAt: new Date() // 데이터 수정 시간 저장 추천
    };

// db는 초기화된 firestore 인스턴스
await setDoc(doc(db, "mindmap", currentMapId), data);
}

async function loadFromFirestore() {

try {
        const docRef = doc(db, "mindmap", currentMapId);
        const docSnap = await getDoc(docRef);

        if (docSnap.exists()) {
        const data = docSnap.data();

        if (docSnap.exists()) {
            const data = docSnap.data();

            nodes = data.nodes || [];
            connections = data.connections || [];
            groups = data.groups || [];
            zoom = data.zoom || 1;
            pan = data.pan || { x: 0, y: 0 };

            if (data.currentProjectName) {
                currentProjectName = data.currentProjectName;
            }

            // ✅ 추가
            if (data.defaultNodeStyle) {
                defaultNodeStyle = data.defaultNodeStyle;
            }
            if (data.defaultLineStyle) {
                defaultLineStyle = data.defaultLineStyle;
            }

            syncDOM();

            if (projectNameBadge) {
                projectNameBadge.innerText = currentProjectName;
            }
        }
    } catch (e) {
        console.error("Firestore load 실패:", e);
    }
}

// --- Toast UI Notifications ---
function showToast(message, type = 'success') {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    
    let icon = '';
    if (type === 'success') {
        icon = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>`;
    } else if (type === 'danger') {
        icon = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>`;
    }
    
    toast.innerHTML = `
        ${icon}
        <span>${message}</span>
        <button style="border:none; background:transparent; color:inherit; font-size:1.1rem; cursor:pointer; font-weight:700;">×</button>
    `;
    
    // Close button
    toast.querySelector('button').addEventListener('click', () => {
        toast.remove();
    });
    
    container.appendChild(toast);
    
    // Auto remove after 3.5 seconds
    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transition = 'opacity 0.4s ease-out';
        setTimeout(() => toast.remove(), 400);
    }, 3500);
}

// --- Clipboard paste image support ---
function handlePasteEvent(e) {
    const items = e.clipboardData.items;
    for (let i = 0; i < items.length; i++) {
        if (items[i].type.indexOf('image') !== -1) {
            const file = items[i].getAsFile();
            const reader = new FileReader();
            reader.onload = function(event) {
                const base64Image = event.target.result;
                const img = new Image();
                img.onload = function() {
                    const center = clientToCanvas(window.innerWidth / 2, window.innerHeight / 2);
                    
                    // Scale image to a reasonable size (e.g. max width 350px) while preserving aspect ratio
                    let w = img.naturalWidth || 300;
                    let h = img.naturalHeight || 200;
                    const maxW = 350;
                    if (w > maxW) {
                        const ratio = maxW / w;
                        w = maxW;
                        h = h * ratio;
                    }
                    
                    addImageNode(center.x, center.y, base64Image, w, h);
                };
                img.src = base64Image;
            };
            reader.readAsDataURL(file);
            e.preventDefault();
            break;
        }
    }
}

function addImageNode(canvasX, canvasY, imageSrc, w, h) {
    saveHistory();
    const id = 'node_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5);
    
    let snappedX = canvasX - w / 2;
    let snappedY = canvasY - h / 2;
    if (gridSnapping) {
        snappedX = Math.round(snappedX / GRID_SIZE) * GRID_SIZE;
        snappedY = Math.round(snappedY / GRID_SIZE) * GRID_SIZE;
    }

    const newNode = {
        id: id,
        type: 'node',
        imageSrc: imageSrc,
        imageAspectRatio: w / h,
        text: '',
        x: snappedX,
        y: snappedY,
        width: w,
        height: h,
        bgColor: 'transparent',
        borderColor: 'transparent',
        borderStyle: 'none',
        borderWidth: 0,
        shadow: false,
        align: 'center'
    };

    nodes.push(newNode);
    syncDOM();
    selectElement(id, false);
    saveToLocalStorage();
    showToast("Screenshot pasted as note!", "success");
}

// --- Print Frame DOM Rendering and Initialization Helpers ---
function updatePrintFrameDOM() {
    let el = document.getElementById('print-frame-element');
    if (!printFrame.active) {
        if (el) el.remove();
        return;
    }
    
    if (!el) {
        el = document.createElement('div');
        el.id = 'print-frame-element';
        el.className = 'print-frame';
        
        const label = document.createElement('div');
        label.className = 'print-frame-label';
        label.innerText = 'A3 Print Area (Landscape)';
        el.appendChild(label);
        
        const resizer = document.createElement('div');
        resizer.className = 'resize-handle handle-se';
        el.appendChild(resizer);
        
        // Add events
        el.addEventListener('mousedown', (e) => {
            if (e.button !== 0 || e.target.classList.contains('resize-handle')) return;
            e.stopPropagation();
            e.preventDefault();
            dragMode = 'drag-print-frame';
            dragStartMouse = { x: e.clientX, y: e.clientY };
            dragStartElementPos['print-frame'] = { x: printFrame.x, y: printFrame.y };
        });
        
        resizer.addEventListener('mousedown', (e) => {
            if (e.button !== 0) return;
            e.stopPropagation();
            e.preventDefault();
            dragMode = 'resize-print-frame';
            dragStartMouse = { x: e.clientX, y: e.clientY };
            dragStartElementPos['print-frame'] = { x: printFrame.x, y: printFrame.y, width: printFrame.width, height: printFrame.height };
        });
        
        canvasElements.appendChild(el);
    }
    
    el.style.left = printFrame.x + 'px';
    el.style.top = printFrame.y + 'px';
    el.style.width = printFrame.width + 'px';
    el.style.height = printFrame.height + 'px';
}

function initializePrintFrameToFitAll() {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    const all = [...nodes, ...groups];
    
    if (all.length === 0) {
        const center = clientToCanvas(window.innerWidth / 2, window.innerHeight / 2);
        printFrame.width = 1414;
        printFrame.height = 1000;
        printFrame.x = center.x - 707;
        printFrame.y = center.y - 500;
        return;
    }
    
    all.forEach(el => {
        minX = Math.min(minX, el.x);
        maxX = Math.max(maxX, el.x + el.width);
        minY = Math.min(minY, el.y);
        maxY = Math.max(maxY, el.y + el.height);
    });
    
    const padding = 50;
    minX -= padding;
    maxX += padding;
    minY -= padding;
    maxY += padding;
    
    const contentW = maxX - minX;
    const contentH = maxY - minY;
    const aspect = 1.41421356;
    
    if (contentW / contentH > aspect) {
        printFrame.width = contentW;
        printFrame.height = contentW / aspect;
        printFrame.x = minX;
        printFrame.y = minY - (printFrame.height - contentH) / 2;
    } else {
        printFrame.height = contentH;
        printFrame.width = contentH * aspect;
        printFrame.y = minY;
        printFrame.x = minX - (printFrame.width - contentW) / 2;
    }
}

// Helper function to wrap text along SVG line paths (supports breaking long words and CJK characters)
function getWrappedLines(text, maxLength) {
    if (!text) return [];
    const paragraphs = text.split('\n');
    const lines = [];
    
    paragraphs.forEach(para => {
        if (para.length <= maxLength) {
            lines.push(para);
            return;
        }
        const words = para.split(' ');
        let currentLine = '';
        
        words.forEach(word => {
            if (word.length > maxLength) {
                // First push whatever we have in currentLine
                if (currentLine) {
                    lines.push(currentLine);
                    currentLine = '';
                }
                // Break the long word into pieces of maxLength
                let tempWord = word;
                while (tempWord.length > maxLength) {
                    lines.push(tempWord.slice(0, maxLength));
                    tempWord = tempWord.slice(maxLength);
                }
                currentLine = tempWord;
            } else if (currentLine.length + word.length + 1 <= maxLength) {
                if (currentLine) {
                    currentLine += ' ' + word;
                } else {
                    currentLine = word;
                }
            } else {
                if (currentLine) {
                    lines.push(currentLine);
                }
                currentLine = word;
            }
        });
        if (currentLine) {
            lines.push(currentLine);
        }
    });
    
    return lines;
}

// Extract connection line double-click split to a global helper to resolve element-recreation bugs
function triggerLineSplit(conn, e) {
    // Get coordinates relative to canvas
    const canvasPos = clientToCanvas(e.clientX, e.clientY);
    
    saveHistory();
    
    // 1. Create a new note node at double click position
    const newNodeId = 'node_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5);
    let snappedX = canvasPos.x - 75;
    let snappedY = canvasPos.y - 22;
    if (gridSnapping) {
        snappedX = Math.round(snappedX / GRID_SIZE) * GRID_SIZE;
        snappedY = Math.round(snappedY / GRID_SIZE) * GRID_SIZE;
    }
    
    const newNode = {
        id: newNodeId,
        type: 'node',
        text: 'New Note',
        x: snappedX,
        y: snappedY,
        width: 150,
        height: 48,
        bgColor: defaultNodeStyle.bgColor,
        borderColor: defaultNodeStyle.borderColor,
        borderStyle: defaultNodeStyle.borderStyle,
        borderWidth: defaultNodeStyle.borderWidth,
        textColor: defaultNodeStyle.textColor,
        fontSize: defaultNodeStyle.fontSize,
        isBold: defaultNodeStyle.isBold,
        isItalic: defaultNodeStyle.isItalic,
        isUnderline: defaultNodeStyle.isUnderline,
        isStrike: defaultNodeStyle.isStrike,
        shadow: defaultNodeStyle.shadow,
        boxStyle: defaultNodeStyle.boxStyle || 'normal',
        align: defaultNodeStyle.align || 'center'
    };
    
    nodes.push(newNode);
    
    // Cache original connection values
    const fromId = conn.fromNodeId;
    const toId = conn.toNodeId;
    
    // 2. Remove old connection
    connections = connections.filter(c => c.id !== conn.id);
    
    // 3. Connect A -> New Note
    const connAId = 'conn_' + Date.now() + '_A_' + Math.random().toString(36).substr(2, 5);
    connections.push({
        id: connAId,
        fromNodeId: fromId,
        toNodeId: newNodeId,
        arrow: conn.arrow !== false,
        lineStyle: conn.lineStyle || 'dashed',
        lineType: conn.lineType || 'straight',
        color: conn.color || '',
        label: '',
        labelColor: conn.labelColor || '',
        labelSize: conn.labelSize || 12,
        labelBold: !!conn.labelBold,
        labelItalic: !!conn.labelItalic
    });
    
    // 4. Connect New Note -> B
    const connBId = 'conn_' + Date.now() + '_B_' + Math.random().toString(36).substr(2, 5);
    connections.push({
        id: connBId,
        fromNodeId: newNodeId,
        toNodeId: toId,
        arrow: conn.arrow !== false,
        lineStyle: conn.lineStyle || 'dashed',
        lineType: conn.lineType || 'straight',
        color: conn.color || '',
        label: '',
        labelColor: conn.labelColor || '',
        labelSize: conn.labelSize || 12,
        labelBold: !!conn.labelBold,
        labelItalic: !!conn.labelItalic
    });
    
    selectedConnectionId = null;
    syncDOM();
    
    // Automatically trigger edit mode for the new node
    setTimeout(() => {
        const nodeEl = document.getElementById(newNodeId);
        if (nodeEl) triggerNodeEdit(nodeEl);
    }, 50);
    
    saveToLocalStorage();
    showToast("Line split and note inserted!", "success");
}

// --- Named Projects Local Storage Helpers ---
function saveProjectToBrowser(name) {
    if (!name || !name.trim()) {
        showToast("프로젝트 이름을 입력하세요.", "danger");
        return;
    }
    
    const projectData = {
        nodes: nodes,
        connections: connections,
        groups: groups,
        zoom: zoom,
        pan: pan,
        defaultNodeStyle: defaultNodeStyle,
        defaultLineStyle: defaultLineStyle,
        updatedAt: new Date().toISOString()
    };
    
    localStorage.setItem(`antigravity_project_${name}`, JSON.stringify(projectData));
    
    // Update recent projects list metadata
    let projectsList = JSON.parse(localStorage.getItem('antigravity_projects_list') || '[]');
    const existingIdx = projectsList.findIndex(p => p.name === name);
    const metaItem = { name: name, updatedAt: new Date().toISOString() };
    
    if (existingIdx > -1) {
        projectsList[existingIdx] = metaItem;
    } else {
        projectsList.push(metaItem);
    }
    
    // Sort descending by date
    projectsList.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
    localStorage.setItem('antigravity_projects_list', JSON.stringify(projectsList));
    
    currentProjectName = name;
    if (projectNameBadge) {
        projectNameBadge.innerText = currentProjectName;
    }
    
    saveToLocalStorage(); // Sync active state
    showToast(`"${name}" 프로젝트가 저장되었습니다.`, "success");
}

function loadProjectFromBrowser(name) {
    const raw = localStorage.getItem(`antigravity_project_${name}`);
    if (!raw) {
        showToast("프로젝트 데이터를 찾을 수 없습니다.", "danger");
        return;
    }
    
    try {
        const data = JSON.parse(raw);
        saveHistory();
        
        nodes = data.nodes || [];
        connections = data.connections || [];
        groups = data.groups || [];
        zoom = data.zoom || 1.0;
        pan = data.pan || { x: 0, y: 0 };
        
        if (data.defaultNodeStyle) defaultNodeStyle = data.defaultNodeStyle;
        if (data.defaultLineStyle) defaultLineStyle = data.defaultLineStyle;
        
        currentProjectName = name;
        if (projectNameBadge) {
            projectNameBadge.innerText = currentProjectName;
        }
        
        selectedElementIds = [];
        selectedConnectionId = null;
        
        syncDOM();
        updateSidebar();
        updateViewportTransform();
        saveToLocalStorage();
        
        if (loadModal) loadModal.style.display = 'none';
        showToast(`"${name}" 프로젝트를 불러왔습니다.`, "success");
    } catch (e) {
        console.error("Failed to load project:", e);
        showToast("프로젝트 파일 해석 오류", "danger");
    }
}

function deleteProjectFromBrowser(name) {
    localStorage.removeItem(`antigravity_project_${name}`);
    
    let projectsList = JSON.parse(localStorage.getItem('antigravity_projects_list') || '[]');
    projectsList = projectsList.filter(p => p.name !== name);
    localStorage.setItem('antigravity_projects_list', JSON.stringify(projectsList));
    
    showToast(`"${name}" 프로젝트가 삭제되었습니다.`, "danger");
    renderRecentProjectsList(); // Re-render list
}

function renderRecentProjectsList() {
    const listContainer = document.getElementById('recent-projects-list');
    if (!listContainer) return;
    
    const list = JSON.parse(localStorage.getItem('antigravity_projects_list') || '[]');
    if (list.length === 0) {
        listContainer.innerHTML = `<div style="padding: 15px; text-align: center; color: var(--text-secondary); font-size: 0.9rem;">최근 작업한 프로젝트가 없습니다.</div>`;
        return;
    }
    
    listContainer.innerHTML = '';
    list.forEach(project => {
        const item = document.createElement('div');
        item.className = 'recent-project-item';
        item.style.display = 'flex';
        item.style.justify = 'space-between';
        item.style.alignItems = 'center';
        item.style.padding = '10px 15px';
        item.style.borderBottom = '1px solid var(--panel-border)';
        item.style.gap = '10px';
        
        // Format timestamp
        const dateObj = new Date(project.updatedAt);
        const formattedDate = dateObj.toLocaleString('ko-KR', { hour12: false });
        
        item.innerHTML = `
            <div style="flex-grow: 1; display: flex; flex-direction: column; overflow: hidden; text-align: left;">
                <span class="project-name-link" style="font-weight: 600; color: var(--text-primary); cursor: pointer; text-overflow: ellipsis; white-space: nowrap; overflow: hidden;" title="열기 (Open)">${project.name}</span>
                <span style="font-size: 0.75rem; color: var(--text-secondary); margin-top: 2px;">수정일: ${formattedDate}</span>
            </div>
            <div style="display: flex; gap: 6px; flex-shrink: 0;">
                <button class="action-btn primary-action btn-open-project" style="padding: 4px 10px; font-size: 0.8rem;">열기</button>
                <button class="action-btn btn-delete-project" style="padding: 4px 10px; font-size: 0.8rem; background: rgba(239, 68, 68, 0.15); border: 1px solid rgba(239, 68, 68, 0.3); color: #f87171;">삭제</button>
            </div>
        `;
        
        // Add events
        const nameLink = item.querySelector('.project-name-link');
        const openBtn = item.querySelector('.btn-open-project');
        const deleteBtn = item.querySelector('.btn-delete-project');
        
        const openProjectHandler = () => {
            loadProjectFromBrowser(project.name);
        };
        
        nameLink.addEventListener('click', openProjectHandler);
        openBtn.addEventListener('click', openProjectHandler);
        
        deleteBtn.addEventListener('click', () => {
            if (confirm(`"${project.name}" 프로젝트를 정말로 삭제하시겠습니까?`)) {
                deleteProjectFromBrowser(project.name);
            }
        });
        
        listContainer.appendChild(item);
    });
}

function setupProjectModalEvents() {
    // Save modal triggers
    document.getElementById('btn-close-save').addEventListener('click', () => {
        saveModal.style.display = 'none';
    });
    
    document.getElementById('btn-save-browser').addEventListener('click', () => {
        const name = inputSaveProjectName.value.trim();
        if (name) {
            saveProjectToBrowser(name);
            saveModal.style.display = 'none';
        } else {
            showToast("프로젝트 이름을 입력하세요.", "warning");
        }
    });
    
    document.getElementById('btn-save-file').addEventListener('click', () => {
        const name = inputSaveProjectName.value.trim();
        if (name) {
            currentProjectName = name;
            if (projectNameBadge) {
                projectNameBadge.innerText = currentProjectName;
            }
            saveToLocalStorage();
        }
        exportToFile();
        saveModal.style.display = 'none';
    });
    
    // Load modal triggers
    document.getElementById('btn-close-load').addEventListener('click', () => {
        loadModal.style.display = 'none';
    });
    
    document.getElementById('btn-load-file-trigger').addEventListener('click', () => {
        document.getElementById('file-input').click();
        loadModal.style.display = 'none';
    });
    
    // Badge click to trigger rename / save
    if (projectNameBadge) {
        projectNameBadge.addEventListener('click', () => {
            saveModal.style.display = 'flex';
            inputSaveProjectName.value = currentProjectName;
            inputSaveProjectName.focus();
            inputSaveProjectName.select();
        });
    }
    
    // Close on overlay click
    saveModal.addEventListener('click', (e) => {
        if (e.target === saveModal) saveModal.style.display = 'none';
    });
    loadModal.addEventListener('click', (e) => {
        if (e.target === loadModal) loadModal.style.display = 'none';
    });
}

// --- Copy & Paste Functionality ---
function copySelection() {
    if (selectedElementIds.length === 0) return;
    
    const copiedNodes = nodes.filter(n => selectedElementIds.includes(n.id));
    const copiedGroups = groups.filter(g => selectedElementIds.includes(g.id));
    
    // Find connections between copied nodes
    const copiedNodeIds = new Set(copiedNodes.map(n => n.id));
    const copiedConns = connections.filter(c => 
        copiedNodeIds.has(c.fromNodeId) && copiedNodeIds.has(c.toNodeId)
    );
    
    const clipboard = {
        nodes: copiedNodes,
        groups: copiedGroups,
        connections: copiedConns
    };
    
    try {
        localStorage.setItem('mindmap_clipboard', JSON.stringify(clipboard));
        showToast("선택한 요소가 복사되었습니다.", "success");
    } catch (err) {
        console.error("Failed to copy to clipboard:", err);
    }
}

function pasteSelection() {
    try {
        const raw = localStorage.getItem('mindmap_clipboard');
        if (!raw) return;
        
        const clipboard = JSON.parse(raw);
        if (!clipboard.nodes && !clipboard.groups) return;
        
        saveHistory();
        
        const idMap = {};
        
        // 1. Paste Groups
        if (clipboard.groups) {
            clipboard.groups.forEach(g => {
                const newId = 'group_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5);
                idMap[g.id] = newId;
                
                const clonedGroup = {
                    ...g,
                    id: newId,
                    x: g.x + 30,
                    y: g.y + 30
                };
                groups.push(clonedGroup);
            });
        }
        
        // 2. Paste Nodes
        if (clipboard.nodes) {
            clipboard.nodes.forEach(n => {
                const newId = 'node_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5);
                idMap[n.id] = newId;
                
                const clonedNode = {
                    ...n,
                    id: newId,
                    x: n.x + 30,
                    y: n.y + 30
                };
                nodes.push(clonedNode);
            });
        }
        
        // 3. Paste Connections
        if (clipboard.connections) {
            clipboard.connections.forEach(c => {
                const newFrom = idMap[c.fromNodeId];
                const newTo = idMap[c.toNodeId];
                
                if (newFrom && newTo) {
                    const newConnId = 'conn_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5);
                    const clonedConn = {
                        ...c,
                        id: newConnId,
                        fromNodeId: newFrom,
                        toNodeId: newTo
                    };
                    connections.push(clonedConn);
                }
            });
        }
        
        // Update selection to pasted elements
        selectedElementIds = Object.values(idMap);
        selectedConnectionId = null;
        
        syncDOM();
        updateSidebar();
        saveToLocalStorage();
        showToast("복사한 요소가 붙여넣기 되었습니다.", "success");
    } catch (err) {
        console.error("Failed to paste from clipboard:", err);
    }
}
