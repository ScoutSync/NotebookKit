# NotebookKit Project Brief

## Vision

**NotebookKit** is a backend-agnostic, React-first SDK for building notebook applications.

Instead of creating another notebook product, NotebookKit provides the reusable foundation for embedding notebook experiences into web applications. Execution is delegated to adapters (e.g. Apache Zeppelin, Jupyter), while NotebookKit focuses on presentation, interaction, extensibility, and developer experience.

## Problem

Existing notebook ecosystems have mature execution engines but their user interfaces are primarily designed as complete applications rather than reusable UI frameworks. Embedding a modern notebook experience into a React application remains difficult.

NotebookKit addresses this by separating **Notebook UI** from **Notebook Execution**.

## Goals

- Backend-agnostic architecture
- React-first component library
- TypeScript core with no UI dependency
- Plugin-first extensibility
- Embeddable in any React application
- First-class support for Apache Zeppelin via an adapter
- Future adapters for Jupyter and custom notebook engines

## Non-Goals

- Build a notebook execution engine
- Replace notebook kernels
- Replace Spark, Python, or SQL runtimes

## Architecture

```text
React Components
        │
@notebook/react
        │
@notebook/core
        │
NotebookAdapter Interface
        │
 ┌──────────────┬──────────────┬──────────────┐
 │              │              │
Zeppelin     Jupyter       Custom
 Adapter      Adapter      Adapter
        │
Execution Engine
```

## Core Packages

- @notebook/core
- @notebook/react
- @notebook/plugin-sdk
- @notebook/zeppelin
- @notebook/jupyter
- @notebook/common

## Domain Model

Workspace → Notebook → Cell → Output → Execution

Cells are language-agnostic and outputs are renderer plugins.

## Plugin System

Everything should be extensible:

- Cell types
- Output renderers
- Themes
- Toolbars
- Commands
- Shortcuts
- AI providers
- Sidebars

## Roadmap

### Phase 1
- Monorepo
- Core models
- React renderer
- Markdown and code cells

### Phase 2
- Adapter API
- Zeppelin adapter
- Execution lifecycle
- Output rendering

### Phase 3
- Plugin SDK
- Themes
- Command palette
- Keyboard shortcuts

### Phase 4
- Collaboration
- AI plugins
- Virtualization
- Performance

### Phase 5
- Jupyter adapter
- Documentation
- Sample applications
- Community ecosystem

## Success Criteria

A developer should be able to:

1. Install NotebookKit.
2. Connect any supported adapter.
3. Render a notebook inside an existing React application.
4. Extend behavior without modifying the framework.

## Positioning

> NotebookKit is to notebook applications what Monaco Editor is to code editors: a reusable, extensible UI foundation that separates user experience from execution engines.
