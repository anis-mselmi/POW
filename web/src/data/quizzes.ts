import type { QualificationQuiz, Question, QuestionType, QuizTopic } from '@/types'

type Q = [type: QuestionType, prompt: string, options: string[], correct: number[], explanation: string, code?: string]

function bank(id: string, topic: QuizTopic, description: string, questions: Q[]): QualificationQuiz {
  return {
    id,
    topic,
    title: `${topic} qualification`,
    description,
    timeLimitSec: 8 * 60,
    passingScore: 70,
    maxAttempts: 3,
    questions: questions.map(([type, prompt, options, correct, explanation, code], i): Question => {
      const opts = options.map((text, j) => ({ id: String.fromCharCode(97 + j), text }))
      return {
        id: `${id}-q${i + 1}`,
        type,
        prompt,
        code,
        options: opts,
        correct: correct.map((c) => opts[c].id),
        explanation,
      }
    }),
  }
}

export const quizzes: QualificationQuiz[] = [
  bank('quiz-java', 'Java', 'Core Java language semantics, collections and concurrency basics.', [
    ['single', 'Which collection guarantees insertion order and rejects duplicates?', ['HashSet', 'TreeSet', 'LinkedHashSet', 'ArrayList'], [2], 'LinkedHashSet keeps a linked list of entries in insertion order while enforcing set semantics.'],
    ['code', 'What does this code print?', ['true true', 'false true', 'true false', 'false false'], [1], '`==` compares references; `new String` creates a distinct object. `equals` compares content.', 'String a = "grid";\nString b = new String("grid");\nSystem.out.println((a == b) + " " + a.equals(b));'],
    ['multiple', 'Which statements about `record` classes (Java 16+) are true? (Select all that apply)', ['Fields are implicitly final', 'They can extend another class', 'equals/hashCode are generated', 'They can implement interfaces'], [0, 2, 3], 'Records are final, implicitly extend java.lang.Record (so cannot extend another class), and generate accessors, equals, hashCode and toString.'],
    ['single', 'Which is the safest way to share a counter across threads?', ['int with volatile', 'AtomicInteger', 'Integer field', 'static int'], [1], 'AtomicInteger offers lock-free atomic increments; volatile alone does not make ++ atomic.'],
    ['code', 'What is the result of running this stream?', ['[2, 4]', '[1, 2, 3, 4]', '[4, 16]', '[1, 9]'], [2], 'filter keeps even numbers (2, 4), then map squares them.', 'List.of(1, 2, 3, 4).stream()\n    .filter(n -> n % 2 == 0)\n    .map(n -> n * n)\n    .toList();'],
    ['single', 'What happens when a checked exception is not caught or declared?', ['Runtime crash only', 'Compilation error', 'It is silently ignored', 'It becomes unchecked'], [1], 'Checked exceptions must be caught or declared in the method signature, otherwise the compiler rejects the code.'],
  ]),
  bank('quiz-spring', 'Spring Boot', 'Dependency injection, persistence and REST fundamentals in Spring Boot.', [
    ['single', 'Which annotation combines @Controller and @ResponseBody?', ['@Service', '@RestController', '@Component', '@RequestMapping'], [1], '@RestController is a stereotype that applies @ResponseBody to every handler method.'],
    ['code', 'Loading 100 orders then calling getItems() on each produces 101 queries. What is the issue?', ['Missing @Transactional', 'N+1 query problem', 'Cache stampede', 'Connection pool exhaustion'], [1], 'Lazy collections fetched in a loop cause one query for the list plus one per entity — the N+1 problem. Use a fetch join or entity graph.', 'List<Order> orders = orderRepository.findAll();\nfor (Order o : orders) {\n  total += o.getItems().size();\n}'],
    ['multiple', 'Which approaches can fix an N+1 query in Spring Data JPA? (Select all that apply)', ['JOIN FETCH in a @Query', '@EntityGraph on the repository method', 'Switching the collection to FetchType.EAGER everywhere', 'Batch fetching (hibernate.default_batch_fetch_size)'], [0, 1, 3], 'Fetch joins, entity graphs and batch fetching target the problem; global EAGER loading usually creates new performance issues.'],
    ['single', 'What is the recommended form of dependency injection?', ['Field injection with @Autowired', 'Constructor injection', 'Setter injection', 'Static factory lookup'], [1], 'Constructor injection makes dependencies explicit, supports immutability and simplifies testing.'],
    ['single', 'Which annotation enables Spring’s caching abstraction on a method result?', ['@Cacheable', '@Cached', '@EnableCaching', '@Memoize'], [0], '@Cacheable caches method results; @EnableCaching activates the infrastructure on a configuration class.'],
    ['code', 'What HTTP status does this endpoint return when the item is missing?', ['200', '204', '404', '500'], [2], 'ResponseEntity.notFound().build() produces a 404 with an empty body.', '@GetMapping("/{id}")\nResponseEntity<Item> get(@PathVariable Long id) {\n  return repo.findById(id)\n    .map(ResponseEntity::ok)\n    .orElse(ResponseEntity.notFound().build());\n}'],
  ]),
  bank('quiz-python', 'Python', 'Idiomatic Python, data structures and common pitfalls.', [
    ['code', 'What does this print?', ['[1] [2]', '[1] [1, 2]', '[1, 2] [1, 2]', 'Error'], [1], 'Default arguments are evaluated once; the same list is reused between calls.', 'def add(x, items=[]):\n    items.append(x)\n    return items\n\nprint(add(1), add(2))'],
    ['single', 'Which structure gives O(1) average membership tests?', ['list', 'tuple', 'set', 'str'], [2], 'Sets are hash-based, giving average constant-time membership.'],
    ['multiple', 'Which are immutable built-in types? (Select all that apply)', ['tuple', 'list', 'frozenset', 'str'], [0, 2, 3], 'tuple, frozenset and str are immutable; list is mutable.'],
    ['code', 'What is the value of `result`?', ['{1: 1, 2: 4, 3: 9}', '[1, 4, 9]', '{1, 4, 9}', '(1, 4, 9)'], [0], 'A dict comprehension maps each n to n squared.', 'result = {n: n * n for n in range(1, 4)}'],
    ['single', 'What does `@dataclass(frozen=True)` provide?', ['Thread safety', 'Immutable instances with generated __hash__', 'Faster attribute access', 'Automatic JSON serialisation'], [1], 'frozen=True prevents attribute assignment and makes instances hashable by default.'],
    ['single', 'Which statement best describes a generator?', ['Returns all values at once', 'Lazily yields values on demand', 'Runs code in parallel', 'Caches function results'], [1], 'Generators produce values lazily with `yield`, keeping memory usage low.'],
  ]),
  bank('quiz-react', 'React', 'Rendering model, hooks and component patterns in modern React.', [
    ['single', 'When does a `useEffect` with an empty dependency array run?', ['On every render', 'After the first commit (mount)', 'Before the first render', 'Never'], [1], 'An empty dependency array runs the effect once after mount (twice in StrictMode development to surface bugs).'],
    ['code', 'Clicking the button once increments `count` by how much?', ['1', '2', '3', '0'], [0], 'Each setCount(count + 1) reads the same stale `count`. Use the updater form setCount(c => c + 1) to increment three times.', 'const [count, setCount] = useState(0)\nconst onClick = () => {\n  setCount(count + 1)\n  setCount(count + 1)\n  setCount(count + 1)\n}'],
    ['multiple', 'Which are valid reasons to use `useMemo`? (Select all that apply)', ['Skip an expensive recalculation', 'Keep a stable object reference passed to a memoised child', 'Fetch data on mount', 'Replace all state management'], [0, 1], 'useMemo caches computed values; it is not a data-fetching or state-management tool.'],
    ['single', 'Why should list items have stable `key` props?', ['To style them', 'So React can match items between renders', 'To improve SEO', 'Keys are optional'], [1], 'Keys let React’s reconciliation preserve state and DOM nodes for the right items.'],
    ['code', 'What renders for a logged-out user before the redirect runs?', ['Nothing', 'The private dashboard briefly', 'A 404 page', 'An error'], [1], 'The redirect happens in an effect, after the first paint, so protected content flashes. Guard before rendering instead.', 'function Private() {\n  const user = useUser()\n  const navigate = useNavigate()\n  useEffect(() => { if (!user) navigate("/login") }, [user])\n  return <Dashboard />\n}'],
    ['single', 'Which hook reads a value from the nearest Provider?', ['useRef', 'useContext', 'useReducer', 'useId'], [1], 'useContext returns the value from the closest matching Context provider.'],
  ]),
  bank('quiz-typescript', 'TypeScript', 'Type system fundamentals, narrowing and utility types.', [
    ['single', 'What type is `x` after `const x = ["a", 1] as const`?', ['(string | number)[]', 'readonly ["a", 1]', '[string, number]', 'any[]'], [1], '`as const` produces a readonly tuple of literal types.'],
    ['code', 'Inside the `if` block, what is the type of `value`?', ['string | number', 'string', 'number', 'never'], [1], '`typeof value === "string"` narrows the union to string.', 'function f(value: string | number) {\n  if (typeof value === "string") {\n    // here\n  }\n}'],
    ['multiple', 'Which utility types exist in the standard library? (Select all that apply)', ['Partial<T>', 'Pick<T, K>', 'Nullable<T>', 'Record<K, V>'], [0, 1, 3], 'Partial, Pick and Record are built-in; Nullable is not.'],
    ['single', 'What is the main difference between `unknown` and `any`?', ['None', '`unknown` must be narrowed before use', '`any` is stricter', '`unknown` only holds objects'], [1], 'Values of type unknown must be narrowed before you can operate on them, unlike any.'],
    ['code', 'What is the type of `R`?', ['string', 'number', '"id" | "name"', 'never'], [2], '`keyof` produces a union of property-name literal types.', 'type User = { id: number; name: string }\ntype R = keyof User'],
    ['single', 'Discriminated unions rely on…', ['A shared literal property', 'Class inheritance', 'Index signatures', 'Generics only'], [0], 'A common literal field (e.g. `kind`) lets TypeScript narrow each member in a switch.'],
  ]),
  bank('quiz-sql', 'SQL', 'Querying, joins, indexing and query plans in relational databases.', [
    ['single', 'Which join returns all rows from the left table even without a match?', ['INNER JOIN', 'LEFT JOIN', 'CROSS JOIN', 'SELF JOIN'], [1], 'LEFT JOIN keeps every left row, filling missing right columns with NULL.'],
    ['code', 'Why can this query not use an index on `created_at`?', ['Missing LIMIT', 'Function applied to the indexed column', 'ORDER BY missing', 'It can use the index'], [1], 'Wrapping the column in a function prevents a plain B-tree index from being used. Use a range predicate instead.', "SELECT * FROM ledger\nWHERE DATE(created_at) = '2026-09-30';"],
    ['multiple', 'Which are valid ways to speed up a slow aggregate report? (Select all that apply)', ['Replace correlated subqueries with joins/CTEs', 'Add a composite index matching filter + group columns', 'SELECT * to fetch everything', 'Pre-aggregate with a materialised view'], [0, 1, 3], 'Rewriting subqueries, targeted indexes and materialised views reduce work; SELECT * adds I/O.'],
    ['single', 'What does `EXPLAIN ANALYZE` do in PostgreSQL?', ['Shows the plan without running', 'Runs the query and reports actual timings', 'Rebuilds statistics', 'Locks the table'], [1], 'EXPLAIN ANALYZE executes the statement and reports actual row counts and timings.'],
    ['code', 'How many rows does this return if `orders` has 3 rows for customer 7?', ['1', '3', '0', 'Depends on NULLs'], [0], 'GROUP BY collapses rows per customer_id; with a single customer filtered there is one group.', 'SELECT customer_id, COUNT(*)\nFROM orders\nWHERE customer_id = 7\nGROUP BY customer_id;'],
    ['single', 'Which clause filters groups after aggregation?', ['WHERE', 'HAVING', 'FILTER', 'ON'], [1], 'HAVING applies conditions to aggregated groups; WHERE filters rows before grouping.'],
  ]),
  bank('quiz-git', 'Git', 'Everyday Git workflows: branching, history and collaboration.', [
    ['single', 'Which command creates and switches to a new branch?', ['git branch -d feature', 'git switch -c feature', 'git merge feature', 'git push feature'], [1], '`git switch -c` (or `git checkout -b`) creates and checks out a branch.'],
    ['single', 'What does `git rebase main` do on a feature branch?', ['Deletes main', 'Replays feature commits on top of main', 'Merges feature into main', 'Resets to main'], [1], 'Rebase re-applies your commits onto the tip of main, producing linear history.'],
    ['multiple', 'Which are safe ways to undo a pushed commit on a shared branch? (Select all that apply)', ['git revert <sha>', 'git push --force to main', 'Open a PR with a revert commit', 'git reset --hard then force-push without warning'], [0, 2], 'Revert commits preserve shared history; force-pushing rewritten history disrupts collaborators.'],
    ['code', 'What does this command show?', ['Unstaged changes', 'Changes staged for commit', 'Remote branches', 'Commit history'], [1], '`git diff --staged` compares the index to HEAD.', 'git diff --staged'],
    ['single', 'A merge conflict happens when…', ['Two branches change the same lines differently', 'A branch is too old', 'The remote is offline', 'A file is renamed'], [0], 'Git cannot automatically reconcile overlapping edits to the same region.'],
    ['single', 'What is a good pull request practice?', ['One huge PR per month', 'Small, focused PRs with a clear description', 'No description needed', 'Commit directly to main'], [1], 'Small, well-described PRs are easier to review and safer to merge.'],
  ]),
  bank('quiz-ml', 'Machine Learning', 'Model evaluation, generalisation and production inference.', [
    ['single', 'A model scores 99% on training data and 71% on validation. This is most likely…', ['Underfitting', 'Overfitting', 'Data leakage only', 'Perfect generalisation'], [1], 'A large train/validation gap signals overfitting.'],
    ['multiple', 'Which techniques reduce inference latency? (Select all that apply)', ['INT8 quantisation', 'Batching requests', 'Exporting to an optimised runtime (e.g. ONNX Runtime)', 'Increasing model depth'], [0, 1, 2], 'Quantisation, batching and optimised runtimes reduce latency; deeper models usually increase it.'],
    ['single', 'For a highly imbalanced triage dataset, which metric is most informative?', ['Accuracy', 'AUROC / precision-recall', 'Mean squared error', 'R²'], [1], 'Accuracy is misleading on imbalanced data; ranking metrics and PR curves are more informative.'],
    ['code', 'What is missing before measuring inference latency?', ['model.train()', 'model.eval() and torch.no_grad()', 'optimizer.step()', 'Nothing'], [1], 'eval() disables dropout/batch-norm updates and no_grad() avoids building autograd graphs, both affecting speed and output.', 'model = load_model()\nstart = time.perf_counter()\nout = model(batch)\nprint(time.perf_counter() - start)'],
    ['single', 'Why use a held-out test set?', ['To tune hyper-parameters', 'To estimate performance on unseen data', 'To increase training data', 'It is optional'], [1], 'The test set gives an unbiased estimate only if it is not used during tuning.'],
    ['single', 'Feature scaling matters most for…', ['Decision trees', 'Gradient-descent-based models like logistic regression', 'Random forests', 'Rule-based systems'], [1], 'Gradient-based and distance-based models are sensitive to feature scale; tree models are not.'],
  ]),
  bank('quiz-ux', 'UX & Design', 'Information hierarchy, accessibility and design-system fundamentals.', [
    ['single', 'What is the WCAG AA minimum contrast ratio for normal body text?', ['3:1', '4.5:1', '7:1', '2:1'], [1], 'WCAG 2.x AA requires 4.5:1 for normal text and 3:1 for large text.'],
    ['multiple', 'Which practices improve dashboard readability? (Select all that apply)', ['Put key metrics top-left', 'Use colour as the only signal of status', 'Group related widgets', 'Limit simultaneous chart types'], [0, 2, 3], 'Colour-only signals fail for colour-blind users; hierarchy and grouping aid scanning.'],
    ['single', 'In Figma, what is the main benefit of components with variants?', ['Smaller files', 'Consistent reuse of states from one source of truth', 'Automatic code export', 'Better image quality'], [1], 'Variants centralise states (hover, disabled…) so updates propagate consistently.'],
    ['single', 'What does a logical focus order support?', ['SEO', 'Keyboard and screen-reader users', 'Image loading', 'Animation performance'], [1], 'Focus order determines how keyboard users navigate an interface.'],
    ['single', 'Which is the best first step in redesigning a cluttered dashboard?', ['Pick a colour palette', 'Understand user tasks and priorities', 'Add more charts', 'Change fonts'], [1], 'Redesigns should start from user goals and tasks, not visual styling.'],
    ['multiple', 'Which belong in a design-system token set? (Select all that apply)', ['Colour roles', 'Spacing scale', 'Typography scale', 'Client meeting notes'], [0, 1, 2], 'Tokens encode reusable design decisions such as colour, spacing and type.'],
  ]),
]

export const quizById = (id: string) => quizzes.find((q) => q.id === id)
