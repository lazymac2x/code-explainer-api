import { Hono } from 'hono';
import { cors } from 'hono/cors';

const app = new Hono().basePath('/code-explainer');

app.use('*', cors());

// ─── Language Detection ─────────────────────────────────────

const LANGUAGE_PATTERNS = [
  { lang: 'python', patterns: [/^\s*def\s+\w+\s*\(/m, /^\s*import\s+\w+/m, /^\s*from\s+\w+\s+import/m, /:\s*$/m, /^\s*class\s+\w+[:(]/m, /print\s*\(/m] },
  { lang: 'javascript', patterns: [/\bconst\s+\w+\s*=/, /\blet\s+\w+\s*=/, /\bvar\s+\w+\s*=/, /=>\s*\{/, /\bfunction\s+\w+\s*\(/, /\brequire\s*\(/, /\bmodule\.exports/] },
  { lang: 'typescript', patterns: [/:\s*(string|number|boolean|void|any|unknown|never)\b/, /\binterface\s+\w+/, /\btype\s+\w+\s*=/, /\benum\s+\w+/, /<[A-Z]\w*>/, /\bas\s+(string|number|any)\b/] },
  { lang: 'java', patterns: [/\bpublic\s+(static\s+)?(void|class|int|String|boolean)/, /\bSystem\.out\.print/, /\bimport\s+java\./, /\bnew\s+\w+\s*\(/, /@Override\b/] },
  { lang: 'go', patterns: [/\bfunc\s+\w+\s*\(/, /\bpackage\s+\w+/, /\bimport\s+\(/, /:=\s*/, /\bfmt\.Print/, /\bgo\s+func\s*\(/] },
  { lang: 'rust', patterns: [/\bfn\s+\w+\s*\(/, /\blet\s+mut\s+\w+/, /\buse\s+std::/, /\bimpl\s+\w+/, /&str\b/, /\bResult</, /\bOption</] },
  { lang: 'cpp', patterns: [/#include\s*</, /\bstd::/, /\bcout\s*<</, /\bint\s+main\s*\(/, /\bvoid\s+\w+\s*\(.*\)\s*\{/, /\bnamespace\s+\w+/] },
  { lang: 'c', patterns: [/#include\s*<stdio\.h>/, /\bprintf\s*\(/, /\bint\s+main\s*\(/, /\bmalloc\s*\(/, /\bstruct\s+\w+\s*\{/] },
  { lang: 'ruby', patterns: [/\bdef\s+\w+/, /\bend\b/, /\bputs\s+/, /\battr_accessor\b/, /\bdo\s*\|/, /\brequire\s+['"]/, /=>\s*\w+/] },
  { lang: 'php', patterns: [/<\?php/, /\$\w+\s*=/, /\becho\s+/, /\bfunction\s+\w+\s*\(/, /\bnamespace\s+\w+/, /\buse\s+\w+\\\\/] },
  { lang: 'swift', patterns: [/\bfunc\s+\w+\s*\(/, /\bvar\s+\w+\s*:/, /\blet\s+\w+\s*:/, /\bguard\s+let\b/, /\boptional\b/, /\bprotocol\s+\w+/] },
  { lang: 'kotlin', patterns: [/\bfun\s+\w+\s*\(/, /\bval\s+\w+\s*:/, /\bvar\s+\w+\s*:/, /\bdata\s+class\s+\w+/, /\bobject\s+\w+/, /\?.let\s*\{/] },
  { lang: 'sql', patterns: [/\bSELECT\b/i, /\bFROM\b/i, /\bWHERE\b/i, /\bINSERT\s+INTO\b/i, /\bCREATE\s+TABLE\b/i, /\bJOIN\b/i] },
  { lang: 'bash', patterns: [/^#!.*\/bash/, /\becho\s+/, /\$\{?\w+\}?/, /\bif\s+\[/, /\bfi\b/, /\bfor\s+\w+\s+in\b/] },
];

function detectLanguage(code) {
  const scores = {};
  for (const { lang, patterns } of LANGUAGE_PATTERNS) {
    scores[lang] = patterns.filter(p => p.test(code)).length;
  }
  const best = Object.entries(scores).sort((a, b) => b[1] - a[1])[0];
  if (!best || best[1] === 0) return 'unknown';
  // Prefer TypeScript over JavaScript if TS patterns match
  if (best[0] === 'javascript' && scores['typescript'] >= 2) return 'typescript';
  return best[0];
}

// ─── Code Analysis Utilities ────────────────────────────────

function countLines(code) {
  return code.split('\n').length;
}

function countFunctions(code, lang) {
  const patterns = {
    javascript: /\bfunction\s+\w+\s*\(|(?:const|let|var)\s+\w+\s*=\s*(?:async\s+)?(?:\([^)]*\)|[\w]+)\s*=>/g,
    typescript: /\bfunction\s+\w+\s*\(|(?:const|let|var)\s+\w+\s*=\s*(?:async\s+)?(?:\([^)]*\)|[\w]+)\s*=>/g,
    python: /^\s*def\s+\w+\s*\(/gm,
    java: /\b(?:public|private|protected|static|\s)+[\w<>\[\]]+\s+\w+\s*\([^)]*\)\s*(?:throws\s+[\w,\s]+)?\s*\{/g,
    go: /\bfunc\s+(?:\(\w+\s+\*?\w+\)\s+)?\w+\s*\(/g,
    rust: /\bfn\s+\w+\s*[<(]/g,
    cpp: /\b\w+\s+\w+\s*\([^)]*\)\s*(?:const\s*)?\{/g,
    ruby: /^\s*def\s+\w+/gm,
  };
  const pat = patterns[lang] || patterns.javascript;
  return (code.match(pat) || []).length;
}

function countClasses(code, lang) {
  const patterns = {
    python: /^\s*class\s+\w+/gm,
    javascript: /\bclass\s+\w+/g,
    typescript: /\bclass\s+\w+/g,
    java: /\b(?:public|private|protected)?\s*class\s+\w+/g,
    go: /\btype\s+\w+\s+struct\b/g,
    rust: /\bstruct\s+\w+/g,
    ruby: /^\s*class\s+\w+/gm,
  };
  const pat = patterns[lang] || /\bclass\s+\w+/g;
  return (code.match(pat) || []).length;
}

function calculateCyclomaticComplexity(code) {
  const decisionPoints = [
    /\bif\b/g, /\belse\s+if\b/g, /\belif\b/g,
    /\bfor\b/g, /\bwhile\b/g, /\bcase\b/g,
    /\bcatch\b/g, /\b&&\b/g, /\b\|\|\b/g, /\?[^:]/g,
  ];
  let count = 1;
  for (const pattern of decisionPoints) {
    count += (code.match(pattern) || []).length;
  }
  return count;
}

function getComplexityRating(cc) {
  if (cc <= 5) return { rating: 'Low', risk: 'Simple, low risk' };
  if (cc <= 10) return { rating: 'Moderate', risk: 'Moderate complexity, manageable' };
  if (cc <= 20) return { rating: 'High', risk: 'Complex, higher risk — consider refactoring' };
  return { rating: 'Very High', risk: 'Untestable, very high risk — refactor urgently' };
}

function extractImports(code, lang) {
  const imports = [];
  if (['javascript', 'typescript'].includes(lang)) {
    const matches = code.matchAll(/\bimport\s+(?:[^'"]+\s+from\s+)?['"]([^'"]+)['"]/g);
    for (const m of matches) imports.push(m[1]);
    const req = code.matchAll(/\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g);
    for (const m of req) imports.push(m[1]);
  } else if (lang === 'python') {
    const matches = code.matchAll(/^\s*(?:import|from)\s+([\w.]+)/gm);
    for (const m of matches) imports.push(m[1]);
  } else if (lang === 'java') {
    const matches = code.matchAll(/^\s*import\s+([\w.]+)/gm);
    for (const m of matches) imports.push(m[1]);
  } else if (lang === 'go') {
    const matches = code.matchAll(/["']([\w./]+)["']/g);
    for (const m of matches) imports.push(m[1]);
  }
  return [...new Set(imports)];
}

// ─── Explain Code ────────────────────────────────────────────

function explainCode(code, language) {
  const lang = language || detectLanguage(code);
  const lines = countLines(code);
  const funcs = countFunctions(code, lang);
  const classes = countClasses(code, lang);
  const cc = calculateCyclomaticComplexity(code);
  const { rating } = getComplexityRating(cc);
  const imports = extractImports(code, lang);

  const parts = [];

  // Overall summary
  parts.push(`This is a ${lang} code snippet spanning ${lines} line${lines !== 1 ? 's' : ''}.`);

  if (classes > 0) parts.push(`It defines ${classes} class${classes !== 1 ? 'es' : ''}.`);
  if (funcs > 0) parts.push(`It contains ${funcs} function${funcs !== 1 ? 's' : ''}/method${funcs !== 1 ? 's' : ''}.`);
  if (imports.length > 0) parts.push(`Dependencies used: ${imports.slice(0, 6).join(', ')}${imports.length > 6 ? ` and ${imports.length - 6} more` : ''}.`);

  // Structural analysis
  const hasAsync = /\basync\b|\bawait\b|\bPromise\b/.test(code);
  const hasErrorHandling = /\btry\b|\bcatch\b|\bfinally\b|\berror\b/i.test(code);
  const hasLoops = /\bfor\b|\bwhile\b|\bforEach\b|\bmap\b|\bfilter\b|\breduce\b/.test(code);
  const hasRecursion = detectRecursion(code);
  const hasSideEffects = /console\.|print\(|printf|System\.out|fmt\.Print|echo\s/.test(code);

  const traits = [];
  if (hasAsync) traits.push('asynchronous operations');
  if (hasErrorHandling) traits.push('error handling');
  if (hasLoops) traits.push('iteration/loops');
  if (hasRecursion) traits.push('recursion');
  if (hasSideEffects) traits.push('side effects (I/O or logging)');

  if (traits.length > 0) {
    parts.push(`The code features: ${traits.join(', ')}.`);
  }

  parts.push(`Cyclomatic complexity is ${cc} (${rating} complexity).`);

  // Language-specific insights
  const insights = getLanguageInsights(code, lang);
  if (insights.length > 0) parts.push(...insights);

  return {
    language: lang,
    summary: parts.join(' '),
    details: {
      lines,
      functions: funcs,
      classes,
      cyclomaticComplexity: cc,
      complexityRating: rating,
      hasAsync,
      hasErrorHandling,
      hasLoops,
      hasRecursion,
      imports,
    },
  };
}

function detectRecursion(code) {
  // Extract function names, then check if any function calls itself
  const funcNames = [];
  const namePatterns = [
    /\bfunction\s+(\w+)/g,
    /\bdef\s+(\w+)/g,
    /\bfunc\s+(?:\([^)]*\)\s+)?(\w+)/g,
    /\bfn\s+(\w+)/g,
  ];
  for (const p of namePatterns) {
    for (const m of code.matchAll(p)) funcNames.push(m[1]);
  }
  return funcNames.some(name => {
    const callPattern = new RegExp(`\\b${name}\\s*\\(`, 'g');
    const matches = code.match(callPattern) || [];
    return matches.length > 1;
  });
}

function getLanguageInsights(code, lang) {
  const insights = [];
  if (lang === 'javascript' || lang === 'typescript') {
    if (/\bPromise\.all\b/.test(code)) insights.push('Uses Promise.all for concurrent async operations.');
    if (/\bObject\.keys\b|\bObject\.values\b|\bObject\.entries\b/.test(code)) insights.push('Uses modern Object utilities for iteration.');
    if (/\bspread\b|\.\.\.\w+/.test(code)) insights.push('Uses spread/rest operators for clean data manipulation.');
    if (lang === 'typescript' && /\binterface\b|\btype\s+\w+\s*=/.test(code)) insights.push('Defines TypeScript interfaces/types for type safety.');
  }
  if (lang === 'python') {
    if (/\byield\b/.test(code)) insights.push('Uses generators (yield) for memory-efficient iteration.');
    if (/\bwith\s+\w+/.test(code)) insights.push('Uses context managers for safe resource handling.');
    if (/\[.+\bfor\b.+\bin\b/.test(code)) insights.push('Uses list comprehensions for concise data transformation.');
    if (/\bdecorator\b|@\w+/.test(code)) insights.push('Uses decorators to extend function behavior.');
  }
  if (lang === 'go') {
    if (/\bchan\b/.test(code)) insights.push('Uses channels for goroutine communication.');
    if (/\bgo\s+func/.test(code)) insights.push('Spawns goroutines for concurrent execution.');
    if (/\bdefer\b/.test(code)) insights.push('Uses defer for guaranteed cleanup on function exit.');
  }
  if (lang === 'rust') {
    if (/\bResult</.test(code)) insights.push('Uses Result<T, E> for explicit error propagation.');
    if (/\bOption</.test(code)) insights.push('Uses Option<T> to handle nullable values safely.');
    if (/\bBox</.test(code)) insights.push('Uses heap allocation via Box<T>.');
  }
  return insights;
}

// ─── Generate Docstring ──────────────────────────────────────

function generateDocstring(code, language) {
  const lang = language || detectLanguage(code);

  // Extract function signatures
  const functions = extractFunctions(code, lang);

  if (functions.length === 0) {
    return {
      language: lang,
      docstrings: [],
      note: 'No function definitions detected in the provided code.',
    };
  }

  const docstrings = functions.map(fn => ({
    function: fn.name,
    signature: fn.signature,
    docstring: formatDocstring(fn, lang),
  }));

  return { language: lang, docstrings };
}

function extractFunctions(code, lang) {
  const functions = [];
  const lines = code.split('\n');

  if (['javascript', 'typescript'].includes(lang)) {
    const patterns = [
      /^(?:export\s+)?(?:async\s+)?function\s+(\w+)\s*\(([^)]*)\)/,
      /^(?:export\s+)?(?:const|let|var)\s+(\w+)\s*=\s*(?:async\s+)?(?:function\s*)?\(([^)]*)\)\s*(?:=>\s*)?/,
      /^\s+(\w+)\s*\(([^)]*)\)\s*\{/, // class method
    ];
    for (const line of lines) {
      for (const p of patterns) {
        const m = line.trim().match(p);
        if (m && m[1] && m[1] !== 'if' && m[1] !== 'for' && m[1] !== 'while') {
          const params = (m[2] || '').split(',').map(s => s.trim()).filter(Boolean);
          functions.push({ name: m[1], params, signature: line.trim(), isAsync: /async/.test(line) });
          break;
        }
      }
    }
  } else if (lang === 'python') {
    for (const line of lines) {
      const m = line.match(/^\s*(?:async\s+)?def\s+(\w+)\s*\(([^)]*)\)/);
      if (m) {
        const params = m[2].split(',').map(s => s.trim().split(':')[0].split('=')[0].trim()).filter(p => p && p !== 'self' && p !== 'cls');
        functions.push({ name: m[1], params, signature: line.trim(), isAsync: /async\s+def/.test(line) });
      }
    }
  } else if (lang === 'java') {
    for (const line of lines) {
      const m = line.match(/(?:public|private|protected)\s+(?:static\s+)?(\w[\w<>[\]]*)\s+(\w+)\s*\(([^)]*)\)/);
      if (m) {
        const params = m[3].split(',').map(s => s.trim().split(/\s+/).pop()).filter(Boolean);
        functions.push({ name: m[2], params, returnType: m[1], signature: line.trim() });
      }
    }
  } else if (lang === 'go') {
    for (const line of lines) {
      const m = line.match(/^func\s+(?:\([^)]+\)\s+)?(\w+)\s*\(([^)]*)\)/);
      if (m) {
        const params = m[2].split(',').map(s => s.trim().split(/\s+/)[0]).filter(Boolean);
        functions.push({ name: m[1], params, signature: line.trim() });
      }
    }
  } else if (lang === 'rust') {
    for (const line of lines) {
      const m = line.match(/^(?:pub\s+)?fn\s+(\w+)\s*[<(]([^)]*)\)/);
      if (m) {
        const params = m[2].split(',').map(s => s.trim().split(':')[0].trim()).filter(p => p && p !== 'self' && p !== '&self' && p !== '&mut self');
        functions.push({ name: m[1], params, signature: line.trim() });
      }
    }
  } else {
    // Generic fallback
    for (const line of lines) {
      const m = line.match(/(?:function|def|func|fn)\s+(\w+)\s*\(([^)]*)\)/);
      if (m) {
        const params = m[2].split(',').map(s => s.trim()).filter(Boolean);
        functions.push({ name: m[1], params, signature: line.trim() });
      }
    }
  }

  return functions;
}

function formatDocstring(fn, lang) {
  const { name, params, returnType, isAsync } = fn;
  const paramDesc = params.map(p => p.replace(/[^a-zA-Z0-9_]/g, ''));

  if (['javascript', 'typescript'].includes(lang)) {
    const lines = ['/**', ` * ${toSentenceCase(name)}.`];
    if (isAsync) lines.push(' * @async');
    for (const p of paramDesc) {
      if (p) lines.push(` * @param {*} ${p} - ${toSentenceCase(p)}`);
    }
    lines.push(' * @returns {*} Result of the operation');
    lines.push(' */');
    return lines.join('\n');
  }

  if (lang === 'python') {
    const lines = ['"""', `${toSentenceCase(name)}.`];
    if (isAsync) lines.push('\nThis is a coroutine (async def).');
    if (paramDesc.length > 0) {
      lines.push('\nArgs:');
      for (const p of paramDesc) {
        if (p) lines.push(`    ${p}: Description of ${p}.`);
      }
    }
    lines.push('\nReturns:');
    lines.push('    The result of the operation.');
    lines.push('"""');
    return lines.join('\n');
  }

  if (lang === 'java') {
    const lines = ['/**', ` * ${toSentenceCase(name)}.`];
    for (const p of paramDesc) {
      if (p) lines.push(` * @param ${p} description of ${p}`);
    }
    if (returnType && returnType !== 'void') lines.push(` * @return the result of the operation`);
    lines.push(' */');
    return lines.join('\n');
  }

  if (lang === 'go') {
    return `// ${name} ${toLowerFirst(toSentenceCase(name))}.`;
  }

  if (lang === 'rust') {
    const lines = ['/// ' + toSentenceCase(name) + '.'];
    if (paramDesc.length > 0) {
      lines.push('///');
      lines.push('/// # Arguments');
      lines.push('///');
      for (const p of paramDesc) {
        if (p) lines.push(`/// * \`${p}\` - Description of ${p}`);
      }
    }
    lines.push('///');
    lines.push('/// # Returns');
    lines.push('///');
    lines.push('/// Returns the result of the operation.');
    return lines.join('\n');
  }

  // Generic fallback
  return `/** ${toSentenceCase(name)}. */`;
}

function toSentenceCase(name) {
  // Convert camelCase/snake_case to sentence
  return name
    .replace(/_/g, ' ')
    .replace(/([A-Z])/g, ' $1')
    .trim()
    .replace(/^\w/, c => c.toUpperCase());
}

function toLowerFirst(str) {
  return str.charAt(0).toLowerCase() + str.slice(1);
}

// ─── Analyze Complexity ──────────────────────────────────────

function analyzeComplexity(code, language) {
  const lang = language || detectLanguage(code);
  const lines = code.split('\n');
  const nonEmptyLines = lines.filter(l => l.trim() && !l.trim().startsWith('//') && !l.trim().startsWith('#') && !l.trim().startsWith('*')).length;
  const cc = calculateCyclomaticComplexity(code);
  const { rating, risk } = getComplexityRating(cc);
  const funcs = countFunctions(code, lang);
  const nestingDepth = calculateNestingDepth(code);
  const avgLineLength = lines.reduce((sum, l) => sum + l.length, 0) / lines.length;
  const longLines = lines.filter(l => l.length > 100).length;
  const duplicateRisk = detectDuplicatePatterns(code);

  // Cognitive complexity (simplified)
  const cognitiveComplexity = calculateCognitiveComplexity(code);

  return {
    language: lang,
    metrics: {
      totalLines: lines.length,
      codeLines: nonEmptyLines,
      functions: funcs,
      cyclomaticComplexity: cc,
      cognitiveComplexity,
      nestingDepth,
      averageLineLength: Math.round(avgLineLength),
      longLines,
      duplicateRisk,
    },
    ratings: {
      cyclomatic: { score: cc, rating, risk },
      cognitive: {
        score: cognitiveComplexity,
        rating: cognitiveComplexity <= 5 ? 'Low' : cognitiveComplexity <= 15 ? 'Moderate' : cognitiveComplexity <= 30 ? 'High' : 'Very High',
      },
      nesting: {
        depth: nestingDepth,
        rating: nestingDepth <= 2 ? 'Good' : nestingDepth <= 4 ? 'Acceptable' : 'Deep — consider extraction',
      },
    },
    maintainabilityIndex: calculateMaintainabilityIndex(lines.length, cc, nonEmptyLines),
  };
}

function calculateNestingDepth(code) {
  let max = 0;
  let current = 0;
  for (const ch of code) {
    if (ch === '{' || ch === ':') {
      // Only count { for C-style, approximate for Python
    }
  }
  // Use indentation-based for broader support
  const lines = code.split('\n');
  for (const line of lines) {
    const indent = line.match(/^(\s+)/)?.[1]?.length || 0;
    const depth = Math.floor(indent / 2);
    if (depth > max) max = depth;
  }
  return Math.min(max, 15); // cap at 15
}

function calculateCognitiveComplexity(code) {
  let score = 0;
  let nestLevel = 0;
  const lines = code.split('\n');
  for (const line of lines) {
    const trim = line.trim();
    const indent = (line.match(/^(\s+)/)?.[1]?.length || 0);
    nestLevel = Math.floor(indent / 2);

    // Structural complexity
    if (/\b(if|else if|elif|else)\b/.test(trim)) score += 1 + nestLevel;
    if (/\b(for|while|do)\b/.test(trim)) score += 1 + nestLevel;
    if (/\b(catch|except)\b/.test(trim)) score += 1;
    if (/\b(switch|match)\b/.test(trim)) score += 1;
    // Boolean sequences
    score += (trim.match(/&&|\|\|/g) || []).length;
    // Recursion (simplified)
    if (/\breturn\b.*\b\w+\s*\(/.test(trim)) score += 1;
  }
  return score;
}

function calculateMaintainabilityIndex(loc, cc, sloc) {
  // Simplified MI formula (0-100, higher is better)
  const halsteadVolume = sloc * 4.5; // approximation
  let mi = Math.max(0, 171 - 5.2 * Math.log(halsteadVolume) - 0.23 * cc - 16.2 * Math.log(sloc));
  mi = Math.min(100, (mi * 100) / 171);
  let rating;
  if (mi >= 65) rating = 'High — easy to maintain';
  else if (mi >= 40) rating = 'Moderate — manageable';
  else rating = 'Low — difficult to maintain';
  return { index: Math.round(mi), rating };
}

function detectDuplicatePatterns(code) {
  const lines = code.split('\n').map(l => l.trim()).filter(l => l.length > 10);
  const seen = {};
  let dupes = 0;
  for (const line of lines) {
    seen[line] = (seen[line] || 0) + 1;
    if (seen[line] === 2) dupes++;
  }
  if (dupes === 0) return 'None detected';
  if (dupes <= 2) return 'Low';
  if (dupes <= 5) return 'Moderate';
  return 'High — consider extracting common logic';
}

// ─── Suggest Refactor ────────────────────────────────────────

function suggestRefactor(code, language) {
  const lang = language || detectLanguage(code);
  const suggestions = [];
  const lines = code.split('\n');

  // Long functions
  if (lines.length > 50 && countFunctions(code, lang) <= 2) {
    suggestions.push({
      type: 'extract-function',
      priority: 'high',
      description: 'Function is too long. Extract logical blocks into smaller, named functions to improve readability and testability.',
      location: 'entire file',
    });
  }

  // Deep nesting
  const nestingDepth = calculateNestingDepth(code);
  if (nestingDepth > 4) {
    suggestions.push({
      type: 'reduce-nesting',
      priority: 'high',
      description: `Nesting depth of ${nestingDepth} is too deep. Use early returns (guard clauses), extract nested logic into helper functions, or restructure conditionals.`,
      example: lang === 'javascript' || lang === 'typescript'
        ? 'Replace nested if/else with early return: if (!condition) return; // continue with happy path'
        : 'Use guard clauses to return early instead of nesting logic.',
    });
  }

  // Magic numbers
  const magicNumbers = code.match(/(?<!['"a-zA-Z_])\b([2-9]\d{2,}|\d{4,})\b(?!['"])/g);
  if (magicNumbers && magicNumbers.length > 0) {
    const unique = [...new Set(magicNumbers)].slice(0, 3);
    suggestions.push({
      type: 'extract-constants',
      priority: 'medium',
      description: `Magic numbers found: ${unique.join(', ')}. Extract these into named constants for clarity and maintainability.`,
      example: lang === 'python' ? 'MAX_RETRIES = 300' : 'const MAX_RETRIES = 300;',
    });
  }

  // Long lines
  const longLines = lines.filter((l, i) => l.length > 120).map((l, i) => i + 1);
  if (longLines.length > 0) {
    suggestions.push({
      type: 'line-length',
      priority: 'low',
      description: `${longLines.length} line(s) exceed 120 characters. Break long expressions across multiple lines for readability.`,
    });
  }

  // Duplicated code blocks
  const dupeRisk = detectDuplicatePatterns(code);
  if (dupeRisk !== 'None detected' && dupeRisk !== 'Low') {
    suggestions.push({
      type: 'dry-principle',
      priority: 'high',
      description: 'Duplicate code detected. Apply the DRY (Don\'t Repeat Yourself) principle by extracting repeated logic into reusable functions or modules.',
    });
  }

  // Language-specific suggestions
  if (lang === 'javascript' || lang === 'typescript') {
    if (/\.then\s*\(/.test(code) && /async/.test(code)) {
      suggestions.push({
        type: 'async-consistency',
        priority: 'medium',
        description: 'Mixing .then() chains with async/await. Prefer async/await throughout for consistency and readability.',
      });
    }
    if (/var\s+\w+/.test(code)) {
      suggestions.push({
        type: 'modern-syntax',
        priority: 'medium',
        description: 'Use of var detected. Replace with const (default) or let (if reassigned) for block scoping and clearer intent.',
        example: 'const value = ...; // or let value = ...; if reassigned',
      });
    }
    if (/==(?!=)/.test(code)) {
      suggestions.push({
        type: 'strict-equality',
        priority: 'medium',
        description: 'Use === (strict equality) instead of == to avoid type coercion bugs.',
      });
    }
    if (/for\s*\(\s*(?:var|let)\s+\w+\s*=\s*0/.test(code)) {
      suggestions.push({
        type: 'modern-iteration',
        priority: 'low',
        description: 'Consider using array methods (forEach, map, filter, reduce) instead of index-based for loops for more expressive code.',
      });
    }
  }

  if (lang === 'python') {
    if (/except\s*:/.test(code) || /except\s+Exception/.test(code)) {
      suggestions.push({
        type: 'specific-exceptions',
        priority: 'high',
        description: 'Avoid bare except or catching Exception broadly. Catch specific exception types to handle errors appropriately.',
        example: 'except ValueError as e:',
      });
    }
    if (/open\s*\(/.test(code) && !/with\s+open/.test(code)) {
      suggestions.push({
        type: 'context-manager',
        priority: 'high',
        description: 'Use context manager (with statement) for file operations to ensure files are closed properly.',
        example: 'with open(filename) as f:',
      });
    }
  }

  if (lang === 'java') {
    if (/String\s+\w+\s*=\s*""\s*;/.test(code) && /\+\s*=/.test(code)) {
      suggestions.push({
        type: 'string-builder',
        priority: 'medium',
        description: 'String concatenation in loop detected. Use StringBuilder for efficient string building.',
        example: 'StringBuilder sb = new StringBuilder(); sb.append(...);',
      });
    }
  }

  // High complexity
  const cc = calculateCyclomaticComplexity(code);
  if (cc > 15) {
    suggestions.push({
      type: 'reduce-complexity',
      priority: 'high',
      description: `Cyclomatic complexity of ${cc} is very high. Decompose complex conditionals, extract decision logic into strategy pattern, or split into smaller functions.`,
    });
  }

  if (suggestions.length === 0) {
    suggestions.push({
      type: 'looks-good',
      priority: 'info',
      description: 'No major refactoring issues detected. The code appears well-structured for its size.',
    });
  }

  return {
    language: lang,
    totalSuggestions: suggestions.length,
    suggestions: suggestions.sort((a, b) => {
      const order = { high: 0, medium: 1, low: 2, info: 3 };
      return (order[a.priority] || 3) - (order[b.priority] || 3);
    }),
  };
}

// ─── Input Validation ────────────────────────────────────────

function validateCodeInput(body) {
  if (!body || typeof body !== 'object') {
    return { valid: false, error: 'Request body must be a JSON object' };
  }
  if (!body.code || typeof body.code !== 'string') {
    return { valid: false, error: 'Field "code" is required and must be a string' };
  }
  if (body.code.trim().length === 0) {
    return { valid: false, error: 'Field "code" cannot be empty' };
  }
  if (body.code.length > 50000) {
    return { valid: false, error: 'Field "code" must be under 50,000 characters' };
  }
  if (body.language && typeof body.language !== 'string') {
    return { valid: false, error: 'Field "language" must be a string if provided' };
  }
  return { valid: true };
}

function jsonError(c, status, message) {
  return c.json({ error: { code: status, message } }, status);
}

// ─── API v1 Routes ───────────────────────────────────────────

// GET endpoints return capability descriptions
app.get('/api/v1/detect-language', (c) => {
  return c.json({
    tool: 'detect_language',
    method: 'POST',
    description: 'Detect the programming language of a code snippet',
    body: { code: 'string (required)' },
  });
});

app.get('/api/v1/explain', (c) => {
  return c.json({
    tool: 'explain_code',
    method: 'POST',
    description: 'Get a natural language explanation of a code snippet',
    body: { code: 'string (required)', language: 'string (optional)' },
  });
});

app.get('/api/v1/docstring', (c) => {
  return c.json({
    tool: 'generate_docstring',
    method: 'POST',
    description: 'Generate JSDoc, Python docstring, or language-appropriate documentation',
    body: { code: 'string (required)', language: 'string (optional)' },
  });
});

app.get('/api/v1/complexity', (c) => {
  return c.json({
    tool: 'analyze_complexity',
    method: 'POST',
    description: 'Analyze cyclomatic complexity, cognitive complexity, nesting depth, and maintainability index',
    body: { code: 'string (required)', language: 'string (optional)' },
  });
});

app.get('/api/v1/refactor', (c) => {
  return c.json({
    tool: 'suggest_refactor',
    method: 'POST',
    description: 'Get prioritized refactoring suggestions',
    body: { code: 'string (required)', language: 'string (optional)' },
  });
});

// POST endpoints — core functionality

app.post('/api/v1/detect-language', async (c) => {
  let body;
  try { body = await c.req.json(); } catch { return jsonError(c, 400, 'Invalid JSON body'); }
  const v = validateCodeInput(body);
  if (!v.valid) return jsonError(c, 400, v.error);
  const language = detectLanguage(body.code);
  return c.json({ language, confidence: language === 'unknown' ? 'low' : 'high' });
});

app.post('/api/v1/explain', async (c) => {
  let body;
  try { body = await c.req.json(); } catch { return jsonError(c, 400, 'Invalid JSON body'); }
  const v = validateCodeInput(body);
  if (!v.valid) return jsonError(c, 400, v.error);
  try {
    const result = explainCode(body.code, body.language || null);
    return c.json(result);
  } catch (err) {
    return jsonError(c, 500, `Analysis failed: ${err.message}`);
  }
});

app.post('/api/v1/docstring', async (c) => {
  let body;
  try { body = await c.req.json(); } catch { return jsonError(c, 400, 'Invalid JSON body'); }
  const v = validateCodeInput(body);
  if (!v.valid) return jsonError(c, 400, v.error);
  try {
    const result = generateDocstring(body.code, body.language || null);
    return c.json(result);
  } catch (err) {
    return jsonError(c, 500, `Docstring generation failed: ${err.message}`);
  }
});

app.post('/api/v1/complexity', async (c) => {
  let body;
  try { body = await c.req.json(); } catch { return jsonError(c, 400, 'Invalid JSON body'); }
  const v = validateCodeInput(body);
  if (!v.valid) return jsonError(c, 400, v.error);
  try {
    const result = analyzeComplexity(body.code, body.language || null);
    return c.json(result);
  } catch (err) {
    return jsonError(c, 500, `Complexity analysis failed: ${err.message}`);
  }
});

app.post('/api/v1/refactor', async (c) => {
  let body;
  try { body = await c.req.json(); } catch { return jsonError(c, 400, 'Invalid JSON body'); }
  const v = validateCodeInput(body);
  if (!v.valid) return jsonError(c, 400, v.error);
  try {
    const result = suggestRefactor(body.code, body.language || null);
    return c.json(result);
  } catch (err) {
    return jsonError(c, 500, `Refactor analysis failed: ${err.message}`);
  }
});

// ─── Info / Health ───────────────────────────────────────────

app.get('/', (c) => {
  return c.json({
    name: 'Code Explainer & Docstring Generator',
    version: '1.0.0',
    description: '코드 스니펫을 입력하면 자연어 설명, JSDoc/Python docstring, 복잡도 분석, 리팩터링 힌트를 즉시 반환',
    price_usd: 9.99,
    endpoints: {
      health: 'GET /code-explainer/health',
      mcp: 'POST /code-explainer/mcp (JSON-RPC 2.0)',
      'detect-language': { GET: '/code-explainer/api/v1/detect-language', POST: '/code-explainer/api/v1/detect-language' },
      explain: { GET: '/code-explainer/api/v1/explain', POST: '/code-explainer/api/v1/explain' },
      docstring: { GET: '/code-explainer/api/v1/docstring', POST: '/code-explainer/api/v1/docstring' },
      complexity: { GET: '/code-explainer/api/v1/complexity', POST: '/code-explainer/api/v1/complexity' },
      refactor: { GET: '/code-explainer/api/v1/refactor', POST: '/code-explainer/api/v1/refactor' },
    },
    supported_languages: ['javascript', 'typescript', 'python', 'java', 'go', 'rust', 'cpp', 'c', 'ruby', 'php', 'swift', 'kotlin', 'sql', 'bash'],
  });
});

app.get('/health', (c) => {
  return c.json({ status: 'ok', service: 'code-explainer-worker', version: '1.0.0', timestamp: new Date().toISOString() });
});

// ─── MCP Endpoint (JSON-RPC 2.0) ────────────────────────────

const MCP_SERVER_INFO = {
  name: 'code-explainer-api',
  version: '1.0.0',
};

const MCP_TOOLS = [
  {
    name: 'detect_language',
    description: 'Detect the programming language of a code snippet. Returns the detected language and confidence level.',
    inputSchema: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'The code snippet to analyze' },
      },
      required: ['code'],
    },
  },
  {
    name: 'explain_code',
    description: 'Generate a natural language explanation of a code snippet including structural analysis, features, and summary.',
    inputSchema: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'The code snippet to explain' },
        language: { type: 'string', description: 'Programming language (optional, auto-detected if omitted)' },
      },
      required: ['code'],
    },
  },
  {
    name: 'generate_docstring',
    description: 'Generate JSDoc, Python docstring, Go godoc, or Rust doc comments for functions in the provided code.',
    inputSchema: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'The code snippet containing functions to document' },
        language: { type: 'string', description: 'Programming language (optional, auto-detected if omitted)' },
      },
      required: ['code'],
    },
  },
  {
    name: 'analyze_complexity',
    description: 'Analyze code complexity including cyclomatic complexity, cognitive complexity, nesting depth, and maintainability index.',
    inputSchema: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'The code snippet to analyze' },
        language: { type: 'string', description: 'Programming language (optional, auto-detected if omitted)' },
      },
      required: ['code'],
    },
  },
  {
    name: 'suggest_refactor',
    description: 'Get prioritized refactoring suggestions for code quality improvements.',
    inputSchema: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'The code snippet to review for refactoring opportunities' },
        language: { type: 'string', description: 'Programming language (optional, auto-detected if omitted)' },
      },
      required: ['code'],
    },
  },
];

async function handleMcpToolCall(toolName, args) {
  const { code, language } = args;

  if (!code || typeof code !== 'string' || code.trim().length === 0) {
    throw new Error('Parameter "code" is required and must be a non-empty string');
  }
  if (code.length > 50000) {
    throw new Error('Parameter "code" must be under 50,000 characters');
  }

  switch (toolName) {
    case 'detect_language': {
      const lang = detectLanguage(code);
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({ language: lang, confidence: lang === 'unknown' ? 'low' : 'high' }, null, 2),
        }],
      };
    }

    case 'explain_code': {
      const result = explainCode(code, language || null);
      return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
    }

    case 'generate_docstring': {
      const result = generateDocstring(code, language || null);
      return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
    }

    case 'analyze_complexity': {
      const result = analyzeComplexity(code, language || null);
      return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
    }

    case 'suggest_refactor': {
      const result = suggestRefactor(code, language || null);
      return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
    }

    default:
      throw new Error(`Unknown tool: ${toolName}`);
  }
}

app.post('/mcp', async (c) => {
  let body;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error: invalid JSON' } }, 400);
  }

  const { method, id, params } = body;

  if (!method || typeof method !== 'string') {
    return c.json({ jsonrpc: '2.0', id: id ?? null, error: { code: -32600, message: 'Invalid Request: "method" field is required' } }, 400);
  }

  switch (method) {
    case 'initialize':
      return c.json({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2024-11-05',
          capabilities: { tools: { listChanged: false } },
          serverInfo: MCP_SERVER_INFO,
        },
      });

    case 'notifications/initialized':
      return c.json({ jsonrpc: '2.0', id, result: {} });

    case 'tools/list':
      return c.json({
        jsonrpc: '2.0',
        id,
        result: { tools: MCP_TOOLS },
      });

    case 'tools/call': {
      if (!params?.name) {
        return c.json({ jsonrpc: '2.0', id, error: { code: -32602, message: 'Invalid params: "name" is required' } }, 400);
      }
      try {
        const result = await handleMcpToolCall(params.name, params.arguments || {});
        return c.json({ jsonrpc: '2.0', id, result });
      } catch (err) {
        return c.json({
          jsonrpc: '2.0',
          id,
          error: { code: -32603, message: err.message },
        });
      }
    }

    default:
      return c.json({
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `Method not found: ${method}` },
      });
  }
});

export default app;
