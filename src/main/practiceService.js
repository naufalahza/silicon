export {
  normalizeQuestionLanguageLabel,
  ensureCodingSectionMarkers,
  buildDefaultStarterTemplate
} from './practice/codingTemplates.js'

export {
  MAX_AI_PRACTICE_DIFFICULTY,
  clampAiPracticeDifficulty,
  invalidatePracticeSummaryCache,
  migrateLegacyPracticeDirectory,
  listPracticeItems,
  readPracticeItem,
  deletePracticeItem
} from './practice/practiceRepository.js'

export {
  generateQuestionPractice,
  generateCodingPractice,
  createPracticeFromStructuredData
} from './practice/practiceGenerator.js'

export {
  parseStudentNumericInput,
  runNumericComputationScript,
  evaluateQuestionAnswer,
  resetQuestionAnswer
} from './practice/questionEvaluator.js'

export { runCodingTests } from './practice/codingRunner.js'

export {
  saveCodingDraft,
  switchCodingLanguage,
  evaluateDebuggingIdentification,
  submitCodingSolution
} from './practice/codingPracticeOps.js'
