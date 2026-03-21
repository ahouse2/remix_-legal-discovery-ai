# Contributing to Legal Discovery AI

Thank you for your interest in contributing! This guide provides guidelines and best practices for contributing to Legal Discovery AI.

---

## 📋 Table of Contents

- [Code of Conduct](#code-of-conduct)
- [Getting Started](#getting-started)
- [Development Workflow](#development-workflow)
- [Coding Standards](#coding-standards)
- [Testing Guidelines](#testing-guidelines)
- [Documentation](#documentation)
- [Pull Request Process](#pull-request-process)
- [Issue Reporting](#issue-reporting)
- [Architecture Overview](#architecture-overview)
- [Community](#community)

---

## Code of Conduct

### Our Pledge

We are committed to providing a welcoming and inspiring community for all. Please be respectful and constructive in your interactions.

### Expected Behavior

- Use inclusive language
- Be open to different viewpoints
- Accept constructive criticism
- Focus on what's best for the community

### Unacceptable Behavior

- Harassment or discrimination
- Trolling or insulting comments
- Publishing others' private information
- Other unethical conduct

---

## Getting Started

### Prerequisites

Ensure you have:
- Node.js 18+ installed
- Git for version control
- Code editor (VS Code recommended)
- Neo4j instance (local or cloud)
- Redis (optional but recommended)

### Fork and Clone

```bash
# Fork the repository on GitHub, then clone your fork
git clone https://github.com/your-username/legal-discovery-ai.git
cd legal-discovery-ai

# Install dependencies
npm install

# Create a branch for your work
git checkout -b feature/your-feature-name
```

### Set Up Development Environment

```bash
# Copy environment template
cp .env.example .env

# Edit with your settings
nano .env

# Start development server
npm run dev
```

---

## Development Workflow

### Branch Naming Convention

Use descriptive branch names:

```
feature/add-new-feature
fix/resolve-bug-123
docs/update-readme
refactor/improve-performance
test/add-integration-tests
```

### Commit Message Format

We follow [Conventional Commits](https://www.conventionalcommits.org/):

```
type(scope): subject

body (optional)

footer (optional)
```

**Types:**
- `feat`: New feature
- `fix`: Bug fix
- `docs`: Documentation changes
- `style`: Code style changes (formatting)
- `refactor`: Code refactoring
- `test`: Adding tests
- `chore`: Build/config changes

**Examples:**

```bash
feat(graph): add entity filtering by confidence score

Implemented dropdown filter for entity confidence levels.
Added slider for minimum confidence threshold.

Closes #123

feat(api): implement batch file upload endpoint
fix(timeline): resolve date parsing timezone issue
docs(readme): update installation instructions
refactor(cache): simplify Redis client initialization
test(api): add integration tests for graph endpoints
```

### Making Changes

1. **Create a branch** from `main`
2. **Make commits** following the format above
3. **Run tests** before pushing
4. **Push to your fork**
5. **Open a Pull Request**

---

## Coding Standards

### TypeScript

We use TypeScript in strict mode:

```typescript
// ✅ DO: Use explicit types
function processFile(file: File, options: ProcessOptions): Promise<Result> {
  // Implementation
}

// ❌ DON'T: Use any type
function processFile(file: any, options: any): Promise<any> {
  // Implementation
}
```

**TypeScript Guidelines:**
- Enable strict mode in `tsconfig.json`
- Avoid `any` - use proper types or interfaces
- Use type guards for runtime checks
- Prefer interfaces for object shapes
- Use enums for fixed sets of values

### Code Style

We use ESLint and Prettier:

```bash
# Check code style
npm run lint

# Auto-fix issues
npm run lint:fix

# Format code
npm run format
```

**Style Guidelines:**
- 2 space indentation
- Single quotes for strings
- Semicolons required
- Trailing commas in objects/arrays
- Max line length: 100 characters

### React Components

```typescript
import React, { useState, useEffect } from 'react';

interface Props {
  caseId: string;
  onEntitySelect: (entityId: string) => void;
}

export const EntityList: React.FC<Props> = ({ caseId, onEntitySelect }) => {
  const [entities, setEntities] = useState<Entity[]>([]);
  
  useEffect(() => {
    loadEntities(caseId);
  }, [caseId]);
  
  return (
    <div className="entity-list">
      {/* Component JSX */}
    </div>
  );
};
```

**React Guidelines:**
- Use functional components with hooks
- Define prop types with TypeScript interfaces
- Extract custom hooks for reusable logic
- Keep components small and focused
- Use meaningful variable names

### Error Handling

```typescript
// ✅ DO: Specific error handling
try {
  await processDocument(file);
} catch (error: any) {
  if (error instanceof ValidationError) {
    logger.warn('Invalid file:', error.message);
    throw new ApiError(400, error.message);
  } else if (error instanceof DatabaseError) {
    logger.error('Database error:', error);
    throw new ApiError(500, 'Database operation failed');
  } else {
    logger.error('Unexpected error:', error);
    throw new ApiError(500, 'Internal server error');
  }
}

// ❌ DON'T: Silent failures or generic errors
try {
  await processDocument(file);
} catch (error) {
  console.log(error);
}
```

### Logging

```typescript
import { logger } from '../utils/logger';

// Appropriate log levels
logger.debug('Processing file', { fileId, fileName });
logger.info('File uploaded successfully', { fileId });
logger.warn('Low confidence extraction', { entityId, confidence });
logger.error('Database connection failed', error);
```

---

## Testing Guidelines

### Running Tests

```bash
# All tests
npm test

# Watch mode
npm test -- --watch

# Coverage report
npm test -- --coverage

# E2E tests
npm run test:e2e

# Specific test file
npm test database-service.test.ts
```

### Writing Unit Tests

```typescript
import { describe, it, expect, beforeEach } from '@jest/globals';
import { processEntity } from './entity-processor';

describe('Entity Processor', () => {
  describe('processEntity', () => {
    it('should extract entity name correctly', () => {
      const input = { name: 'John Doe', type: 'PERSON' };
      const result = processEntity(input);
      
      expect(result.name).toBe('John Doe');
      expect(result.confidence).toBeGreaterThan(0.5);
    });

    it('should handle missing properties gracefully', () => {
      const input = { name: undefined, type: 'PERSON' };
      
      expect(() => processEntity(input)).toThrow('Entity name is required');
    });
  });
});
```

**Testing Best Practices:**
- Test one thing per test case
- Use descriptive test names
- Arrange-Act-Assert pattern
- Mock external dependencies
- Test edge cases and errors
- Aim for >80% coverage

### Writing Integration Tests

```typescript
import request from 'supertest';
import { app } from '../server';

describe('Graph API', () => {
  describe('GET /api/graph/entities', () => {
    it('should return paginated entities', async () => {
      const response = await request(app)
        .get('/api/graph/entities?caseId=test&pageSize=10')
        .expect(200);
      
      expect(response.body.success).toBe(true);
      expect(response.body.data).toBeDefined();
      expect(response.body.pagination.totalItems).toBeGreaterThanOrEqual(0);
    });
  });
});
```

---

## Documentation

### Code Comments

```typescript
/**
 * Process uploaded files and extract entities
 * 
 * @param files - Array of files to process
 * @param caseId - Target case identifier
 * @returns Processing results with entity counts
 * 
 * @throws {ValidationError} If file format is unsupported
 * @throws {DatabaseError} If database operation fails
 */
async function processFiles(files: File[], caseId: string): Promise<ProcessResult> {
  // Implementation
}
```

**Comment Guidelines:**
- JSDoc for public functions
- Explain "why" not "what"
- Document parameters and return values
- Note exceptions and edge cases
- Keep comments up to date

### README Updates

Update README.md when:
- Adding new features
- Changing configuration
- Modifying API endpoints
- Updating dependencies

---

## Pull Request Process

### Before Submitting

- [ ] Code follows style guidelines
- [ ] Tests added and passing
- [ ] Documentation updated
- [ ] No TypeScript errors
- [ ] No ESLint warnings
- [ ] Commit messages follow convention

### PR Template

```markdown
## Description
Brief description of changes

## Type of Change
- [ ] Bug fix
- [ ] New feature
- [ ] Breaking change
- [ ] Documentation update

## Testing
Describe testing performed:
- Unit tests added/updated
- Manual testing scenarios
- E2E tests if applicable

## Checklist
- [ ] Code reviewed by team member
- [ ] Tests passing
- [ ] Documentation updated
- [ ] No security issues introduced
```

### Review Process

1. **Submit PR** with clear title and description
2. **Automated checks** run (tests, linting)
3. **Maintainer review** within 48 hours
4. **Address feedback** if requested
5. **Merge** after approval

### Review Guidelines

**Be constructive:**
- Suggest improvements, don't just criticize
- Explain reasoning behind suggestions
- Acknowledge good code

**Be timely:**
- Respond to PRs within 48 hours
- If blocked, communicate clearly
- Follow up on stale PRs

---

## Issue Reporting

### Bug Reports

Use the bug report template:

```markdown
**Description**
Clear description of the bug

**Reproduction Steps**
1. Step 1
2. Step 2
3. Step 3

**Expected Behavior**
What should happen

**Actual Behavior**
What actually happens

**Environment**
- OS: macOS 14.0
- Node: 18.17.0
- Browser: Chrome 120

**Screenshots**
If applicable

**Logs**
Relevant error messages
```

### Feature Requests

```markdown
**Problem Statement**
What problem does this solve?

**Proposed Solution**
How should it work?

**Alternatives Considered**
Other approaches

**Use Cases**
Who will benefit and how?

**Additional Context**
Mockups, examples, references
```

---

## Architecture Overview

### Project Structure

```
legal-discovery-ai/
├── src/                    # Frontend React code
│   ├── components/         # Reusable UI components
│   ├── pages/              # Route pages
│   ├── hooks/              # Custom React hooks
│   └── utils/              # Helper functions
├── server/                 # Backend code
│   ├── services/           # Business logic
│   ├── routes/             # API endpoints
│   ├── __tests__/          # Server tests
│   └── db.ts               # Database layer
├── docs/                   # Documentation
├── e2e/                    # End-to-end tests
└── scripts/                # Build/deployment scripts
```

### Key Technologies

**Frontend:**
- React 18
- TypeScript
- D3.js (graph visualization)
- TailwindCSS

**Backend:**
- Node.js + Express
- TypeScript
- better-sqlite3
- Neo4j
- Redis

**Testing:**
- Jest (unit/integration)
- Playwright (E2E)
- Supertest (API testing)

---

## Community

### Communication

- **GitHub Issues**: Bug reports and feature requests
- **Discussions**: Questions and general discussion
- **Email**: support@legaldiscovery.ai

### Recognition

Contributors are recognized through:
- GitHub Contributors page
- Release notes mentions
- Contributor spotlight (monthly)

### Governance

- Project maintained by core team
- Major decisions discussed publicly
- RFC process for significant changes

---

## License

By contributing, you agree that your contributions will be licensed under the MIT License.

---

*Last updated: 2026-03-19*

*Thank you for contributing to Legal Discovery AI!*
