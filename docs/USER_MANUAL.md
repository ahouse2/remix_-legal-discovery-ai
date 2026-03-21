# User Manual - Legal Discovery AI

Welcome to Legal Discovery AI! This manual will help you get the most out of the platform.

---

## 📋 Table of Contents

- [Getting Started](#getting-started)
- [Dashboard Overview](#dashboard-overview)
- [Uploading Documents](#uploading-documents)
- [Exploring the Knowledge Graph](#exploring-the-knowledge-graph)
- [Using the Timeline](#using-the-timeline)
- [Searching for Information](#searching-for-information)
- [Managing Cases](#managing-cases)
- [Settings & Preferences](#settings--preferences)
- [Tips & Best Practices](#tips--best-practices)
- [FAQ](#faq)

---

## Getting Started

### First Login

1. **Access the application** at http://localhost:3001
2. **Sign in** with your Google account (if OAuth is enabled)
3. **Complete initial setup**:
   - Create your first case
   - Configure AI provider settings
   - Set preferences

### Interface Overview

The main interface consists of:

- **Top Navigation Bar**: Access to all major sections
- **Sidebar**: Case selection and quick filters
- **Main Content Area**: Dynamic content based on selected section
- **Status Bar**: System status and notifications

---

## Dashboard Overview

### Home Dashboard

After logging in, you'll see the home dashboard with:

- **Recent Activity**: Latest uploads and processing status
- **Case Statistics**: Entity counts, relationship counts, timeline events
- **Quick Actions**: Upload files, create case, run refinement
- **System Health**: Database, Neo4j, and Redis status

### Understanding Metrics

| Metric | Description | Good Value |
|--------|-------------|------------|
| Entity Count | Total extracted entities | Varies by case |
| Relationship Count | Connections between entities | Higher = better context |
| Density | Graph connectivity | 0.01 - 0.1 |
| Isolation Rate | Unconnected entities | < 20% |
| Confidence Score | AI extraction confidence | > 0.75 |

---

## Uploading Documents

### Single File Upload

1. Click **"Upload"** in the navigation bar
2. **Drag and drop** a file or click to browse
3. Select the **case folder** (or create new)
4. Click **"Upload"**
5. Wait for processing confirmation

**Supported formats:**
- PDF documents
- Microsoft Word (.docx)
- Text files (.txt)
- Emails (.eml, .msg)
- Images with text (OCR enabled)

### Batch Upload (Multiple Files)

1. Navigate to **Upload > Batch Upload**
2. Select **multiple files** (up to 100)
3. Choose target **case**
4. Click **"Upload All"**
5. Monitor progress in the **Batch Status** panel

**Tips:**
- Maximum 100 files per batch
- Recommended batch size: 15-20 files
- Large batches process faster than individual uploads

### Streaming Upload (Large Files > 100MB)

For files larger than 100MB:

1. Go to **Upload > Large File Upload**
2. Select your file
3. The system automatically uses streaming
4. Progress shown in real-time
5. Pause/resume if needed

**Progress Indicators:**
- 🔄 Processing - File being analyzed
- ✅ Complete - Ready for viewing
- ⚠️ Partial - Some sections failed
- ❌ Failed - Check logs for errors

---

## Exploring the Knowledge Graph

### Opening the Graph

1. Click **"Graph"** in the navigation
2. Select a **case** from the dropdown
3. Wait for graph to load

### Navigation Controls

| Action | Mouse | Touch |
|--------|-------|-------|
| Pan | Left-click + drag | One finger drag |
| Zoom | Scroll wheel | Pinch gesture |
| Center node | Double-click node | Double-tap node |
| Fit to screen | Press "F" key | Tap fit button |

### Understanding Nodes

**Entity Types (Color-Coded):**

- 🔵 **PERSON**: Individuals mentioned in documents
- 🟢 **ORGANIZATION**: Companies, agencies, institutions
- 🟡 **DATE**: Temporal references
- 🟣 **LOCATION**: Places, addresses, jurisdictions
- 🟠 **LEGAL_CONCEPT**: Laws, regulations, legal principles
- 🔴 **CASE_CITATION**: References to other cases

### Understanding Relationships

Relationships connect entities and show:

- **Direction**: Arrow points from source to target
- **Type**: Nature of connection (e.g., "WORKS_FOR", "LOCATED_IN")
- **Confidence**: Line opacity indicates AI confidence
- **Weight**: Line thickness shows relationship strength

### Interacting with the Graph

**Click on Node:**
- View entity details
- See connected relationships
- Access source documents
- Edit entity properties

**Right-Click Menu:**
- Expand neighborhood (show connections)
- Hide node
- Focus on node
- Export subgraph

**Search in Graph:**
1. Click search icon (🔍)
2. Type entity name
3. Results highlight matching nodes
4. Click result to focus

### Quality Dashboard

Access via **Graph > Quality**:

- **Overall Score**: 0-100 quality rating
- **Metrics Breakdown**: Density, isolation, confidence
- **Refinement History**: Past improvement operations
- **Manual Refine Button**: Trigger immediate refinement

**When to Refine:**
- Overall score < 80%
- High isolation rate (> 30%)
- After uploading many new documents
- Before critical analysis

---

## Using the Timeline

### Opening the Timeline

1. Click **"Timeline"** in navigation
2. Select **case**
3. Timeline loads with events

### Timeline Views

**Chronological View:**
- Events arranged by date
- Scroll horizontally through time
- Color-coded by event type

**Category View:**
- Grouped by event type
- Filings, hearings, motions, etc.
- Expandable categories

### Filtering Events

**Date Range:**
1. Click date range selector
2. Choose start and end dates
3. Timeline updates automatically

**Event Type:**
1. Open filter panel
2. Check/uncheck event types
3. Multiple selections allowed

**Confidence Threshold:**
1. Adjust confidence slider
2. Hides low-confidence extractions
3. Recommended: > 0.6

### Event Details

Click an event card to see:

- **Description**: What happened
- **Date**: When it occurred
- **Participants**: People/organizations involved
- **Source Documents**: Where extracted from
- **Confidence Score**: AI confidence level

**Citation Links:**
- Hover over citation to preview document
- Click to open full document
- Highlighted text shows extraction source

---

## Searching for Information

### Basic Search

1. Click search bar (top right)
2. Enter search terms
3. Press Enter

**Search Tips:**
- Use quotes for exact phrases: `"breach of contract"`
- Boolean operators: `AND`, `OR`, `NOT`
- Wildcards: `contract*` matches contracts, contractual

### Advanced Search

Click **⚙️** next to search bar for advanced options:

**Field-Specific Search:**
- `entity:"John Doe"` - Search entities
- `document:invoice` - Search documents
- `event:filing` - Search events
- `date:>2024-01-01` - Filter by date

**Faceted Filters:**
- Entity type checkboxes
- Date range slider
- Confidence threshold
- Document type selector

### Semantic Search

Semantic search finds conceptually similar content:

1. Enter natural language query
2. Toggle **"Semantic Search"** on
3. Results ranked by meaning, not keywords

**Example:**
```
Query: "agreements signed in March"
Results: Contracts executed in March (even without "signed")
```

---

## Managing Cases

### Creating a Case

1. Click **"Cases"** > **"New Case"**
2. Enter case details:
   - Case name
   - Case number (optional)
   - Description
   - Start date
3. Click **"Create"**

### Case Settings

Access via **Cases > [Select Case] > Settings**:

**General:**
- Rename case
- Update description
- Change status (Active/Archived)

**Permissions:**
- Add/remove team members
- Set access levels (View/Edit/Admin)

**Data Management:**
- Export all data
- Delete case (irreversible!)
- Archive case

### Switching Between Cases

Use the **case dropdown** in the sidebar:
- Shows recent cases
- Search for specific case
- Quick stats for each case

---

## Settings & Preferences

### Accessing Settings

Click your **profile icon** (top right) > **"Settings"**

### Account Settings

**Profile:**
- Display name
- Profile picture
- Email preferences

**Security:**
- Change password
- Two-factor authentication
- Active sessions

### Application Preferences

**Display:**
- Theme (Light/Dark/System)
- Compact mode
- Font size

**Graph:**
- Default layout (Force-directed/Hierarchical)
- Node size multiplier
- Show/hide labels
- Animation speed

**Timeline:**
- Default view (Chronological/Category)
- Events per page
- Date format

**Notifications:**
- Email notifications
- Processing complete alerts
- Quality threshold alerts

### AI Provider Settings

**Configure LLM:**
- Select provider (OpenRouter/Google/Ollama)
- Choose default model
- Set temperature (creativity vs precision)
- Token budget limits

---

## Tips & Best Practices

### Document Upload

✅ **DO:**
- Upload related documents together (batch processing)
- Use descriptive filenames
- Organize by case folders
- Verify OCR quality for scanned documents

❌ **DON'T:**
- Upload corrupted files
- Mix unrelated cases
- Upload extremely large files without streaming

### Graph Exploration

✅ **DO:**
- Start with high-level view, then zoom in
- Use search to find specific entities
- Run refinement if quality is low
- Export important subgraphs

❌ **DON'T:**
- Try to view entire graph at once (use filters)
- Ignore low-confidence entities (verify manually)
- Forget to save custom views

### Timeline Analysis

✅ **DO:**
- Filter by relevant date ranges
- Cross-reference with documents
- Look for gaps in chronology
- Export timeline for reports

❌ **DON'T:**
- Assume all dates are accurate (verify critical dates)
- Ignore uncategorized events
- Over-filter (might miss important context)

### Performance Optimization

✅ **DO:**
- Use pagination for large result sets
- Enable Redis caching
- Archive old cases
- Clear browser cache periodically

❌ **DON'T:**
- Load thousands of entities without filtering
- Keep unnecessary browser tabs open
- Ignore system health warnings

---

## FAQ

### General Questions

**Q: How many documents can I upload?**
A: No hard limit, but performance may degrade with >10,000 documents per case. Consider splitting into sub-cases.

**Q: How long does processing take?**
A: Approximately 2 seconds per page, depending on document complexity and LLM provider.

**Q: Can I edit extracted entities?**
A: Yes! Click on an entity, then click "Edit" to modify name, type, or properties.

**Q: Is my data secure?**
A: Yes. Data is stored locally or in your cloud account. We don't access your documents.

### Technical Questions

**Q: Why is the graph loading slowly?**
A: Large graphs (>5000 entities) may take time. Use filters to reduce visible nodes, or enable lazy loading.

**Q: What if entity extraction is inaccurate?**
A: Manually edit incorrect entities, then run refinement. Consider adjusting LLM temperature or trying a different model.

**Q: Can I export data for external analysis?**
A: Yes. Use **Export** in case settings to download CSV, JSON, or GraphML formats.

**Q: How do I backup my data?**
A: Regular backups are recommended. See Deployment Guide for automated backup scripts.

### Billing Questions

**Q: Which features require API credits?**
A: LLM-powered features (entity extraction, embedding generation) consume API credits. Local processing with Ollama is free.

**Q: How can I reduce API costs?**
A: Use smaller models for simple tasks, enable caching, batch process documents, or use local LLM (Ollama).

---

## Getting Help

**In-App Support:**
- Click **Help** (?) icon for contextual help
- Tooltips explain most features
- Video tutorials in Resources section

**Documentation:**
- README.md for setup instructions
- API_DOCUMENTATION.md for developers
- DEPLOYMENT.md for IT administrators

**Contact Support:**
- Email: support@legaldiscovery.ai
- GitHub Issues: Report bugs and feature requests
- Community Forum: Discuss with other users

---

*Last updated: 2026-03-19*

*Legal Discovery AI - Transforming legal document discovery through intelligent analysis*
