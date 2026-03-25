# Design Guidelines: Production Variance Analysis Tool

## Design Approach
**System Selected**: Carbon Design System (IBM) - optimized for data-heavy enterprise applications with complex information hierarchies and analytical workflows.

**Core Principles**:
- Clarity over decoration - every pixel serves the data
- Consistent information density across views
- Progressive disclosure through drill-down patterns
- Scannable layouts optimized for rapid decision-making

---

## Typography System

**Font Stack**: IBM Plex Sans (primary), system fallback
- **Display Headers** (Dashboard titles): 32px/40px, Semibold
- **Section Headers** (Loss categories, station names): 20px/28px, Medium  
- **Data Labels**: 14px/20px, Regular
- **Metrics/Numbers**: 24px-48px (contextual), Semibold, tabular-nums
- **Body Text**: 14px/20px, Regular
- **Small Text** (timestamps, metadata): 12px/16px, Regular

**Hierarchy Rules**:
- Metrics dominate visually (largest, boldest)
- Section headers create clear content boundaries
- Data labels remain subtle but legible
- All numerical data uses tabular figures for alignment

---

## Layout System

**Spacing Scale**: Tailwind units of 2, 4, 6, 8, 12, 16, 24
- Component internal padding: p-4, p-6
- Section spacing: mb-8, mb-12
- Card gaps: gap-6
- Dense data areas: gap-2, gap-4

**Grid Structure**:
- Dashboard cards: 2-3 column grid (lg:grid-cols-2, xl:grid-cols-3)
- Detail views: Single column max-w-7xl
- Data tables: Full-width within container
- Drill-down panels: Sidebar 320px + main content area

**Container Widths**:
- Main dashboard: max-w-7xl
- Detail panels: max-w-6xl  
- Data explorer: full-width with inner max-w-7xl
- Modal/overlays: max-w-4xl

---

## Component Library

### Dashboard Cards
- Elevated surface with subtle border
- Header with title + action button/dropdown
- Primary metric display (large numerical value)
- Supporting metrics/sparklines below
- Consistent padding: p-6
- Rounded corners: rounded-lg

### Data Visualization Components

**Line Chart (Actual vs Plan)**:
- Dual-axis with clear legend
- Grid lines for readability
- Hover tooltips with precise values
- Date range on x-axis, units on y-axis
- Delta highlighted with area fill

**Waterfall Chart (Loss Breakdown)**:
- Horizontal bars showing cumulative loss
- Clear labels for each loss category
- Running total displayed
- Connects planned → actual through losses

**Timeline View (Station Events)**:
- Horizontal time axis
- Event markers with duration bars
- Color-coded by event type (fault/stop/warning)
- Expandable details on click
- Swim lanes for multiple stations

**Bar Charts (Station Comparison)**:
- Horizontal orientation for long station names
- Sortable by value
- Click to drill down
- Magnitude encoding through length

### Navigation & Drill-Down

**Breadcrumb Navigation**:
- Band > Loss Category > Station > Event
- Each level clickable to navigate back
- Located at top of content area
- Separator: "/" with spacing

**Drill-Down Cards**:
- Clickable entire card surface
- Hover state: subtle elevation increase
- Cursor: pointer
- Visual indicator (arrow/chevron) on hover

### Data Tables

**Structure**:
- Sticky header on scroll
- Alternating row backgrounds for scannability
- Right-aligned numerical columns
- Left-aligned text columns
- Sortable column headers
- Row hover states

**Filters**:
- Top bar with multi-select dropdowns
- Active filter chips displayed
- Clear all option
- Filter count badge

**Pagination**:
- Bottom-aligned
- Rows per page selector (25/50/100)
- Page numbers with first/last jumps

### Metric Display Patterns

**Primary KPI Card**:
- Large numerical value (48px)
- Metric label above (14px)
- Trend indicator (up/down arrow + %)
- Comparison period in smaller text
- Compact: 200-240px wide

**Loss Category Card**:
- Category name (20px Medium)
- Loss value (32px Semibold)
- Percentage of total
- Mini bar showing proportion
- Background subtle fill
- Clickable for drill-down

### Control Elements

**Date Range Picker**:
- Preset options: Last 7 days, Last 30 days, Custom
- Calendar dropdown for custom selection
- Clear selected range option
- Positioned top-right of dashboard

**Filter Dropdowns**:
- Multi-select with checkboxes
- Search within dropdown
- Selected count badge
- Apply/Clear actions

**Action Buttons**:
- Primary: Export data, Apply filters
- Secondary: Reset, Clear
- Icon + text for clarity
- Consistent sizing: h-10 px-4

---

## Page Layouts

### Page 1: Band Overview Dashboard
**Structure**: 
- Top bar: Band selector + date range picker (h-16)
- Hero metrics row: 3 cards (Planned, Actual, Delta) - grid-cols-3
- Trend chart: Full width, h-96
- Loss breakdown: 2-column grid showing 6 loss categories
- Footer: Last updated timestamp

### Page 2: Loss Category Drill-Down  
**Structure**:
- Breadcrumb navigation
- Category summary card (loss value, % of total, timeframe)
- Contributing stations: Horizontal bar chart, sortable
- Event timeline: Full-width, zoomable time scale
- Related data table: Detailed event list with filters

### Page 3: Station Detail View
**Structure**:
- Breadcrumb navigation  
- Station header: Name, shift, metrics summary
- 3-column metrics: Availability, Performance, Quality
- Timeline visualization: Events by hour/day
- Tabbed sections: Q-Stops | PLC Messages | Faults
- Each tab: Filterable data table

### Page 4: Data Explorer
**Structure**:
- Sidebar filters (320px): Dataset selector, column filters, date range
- Main area: Data table with search bar
- Top controls: Export, column visibility, refresh
- Table features: Sort, filter, pagination
- Detail drawer: Slides in from right on row click (480px)

---

## Interaction Patterns

**Click Behaviors**:
- Cards: Full surface clickable for drill-down
- Charts: Hover for tooltips, click for drill-down
- Table rows: Click to expand details
- Breadcrumbs: Navigate up hierarchy

**Loading States**:
- Skeleton screens for chart areas
- Spinner for data tables
- Progressive rendering for large datasets
- "Loading..." text with animated dots

**Empty States**:
- Icon + message centered
- Suggested action (adjust filters, select date range)
- Not harsh/error-like, informative tone

---

## Accessibility & Usability

**Keyboard Navigation**:
- Tab order follows visual hierarchy
- Arrow keys for table navigation
- Esc to close modals/dropdowns
- Enter to activate buttons/links

**Visual Hierarchy**:
- F-pattern layout for dashboard scanning
- Metrics largest → headers medium → labels small
- Critical data always above the fold
- Secondary details below or in expandable sections

**Data Density Balance**:
- Dashboard: Medium density (breathable)
- Drill-down views: Higher density (information-rich)
- Data explorer: Highest density (power user mode)
- Consistent vertical rhythm: 8px baseline grid

---

## Images
No hero images required. This is a data-first application where visualizations (charts, graphs, timelines) serve as the primary visual elements. All imagery is functional: icons for event types, status indicators, and data visualizations.