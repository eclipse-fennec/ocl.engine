# @emfts/ocl.engine

OCL (Object Constraint Language) expression evaluator built on the EMFTs framework.

## Features

- Evaluation of OCL expressions against EObject models
- Constraint validation with diagnostic reporting
- Full OCL standard library (collection operations, type operations, etc.)
- Switch-based AST visitor pattern (via `@emfts/ocl.model`)

## Installation

```bash
npm install @emfts/ocl.engine
```

## Usage

```typescript
import { OclEngine } from '@emfts/ocl.engine'

const engine = new OclEngine()

// Evaluate an OCL expression
const result = engine.evaluate(expression, { self: myEObject })

// Validate constraints
const diagnostics = engine.check(constraint, { self: myEObject })
```

## Development

### Prerequisites

- Node.js 20 or 22
- npm

### Build

```bash
npm install
npm run build
```

## Project Structure

```
src/
  OclEngine.ts          # Main engine facade
  OclEvaluator.ts       # AST visitor / expression evaluator
  OclEvalEnvironment.ts # Variable scoping environment
  OclStdlib.ts          # OCL standard library operations
  OclInvalid.ts         # OclInvalid sentinel value
  index.ts              # Public API exports
```

## License

[EPL-2.0](https://www.eclipse.org/legal/epl-2.0/)
