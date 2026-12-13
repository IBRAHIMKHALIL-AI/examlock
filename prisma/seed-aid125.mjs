import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const SUBJECT = "Data Fundamentals (AID 125)";
const ACCESS_CODE = "AID125-QUIZ";

const questionsData = [
  {
    prompt:
      'In a university student system, the average exam mark is calculated as 85.0 and Student 24003 is flagged as "At risk" (attendance 65%, mark 78). Later, the department decides to offer Student 24003 tutoring, archives final transcripts in PDF/A with periodic integrity checks, and destroys temporary exam exports using cryptographic erasure logged in an audit trail. Which sequence correctly maps these actions?',
    options: [
      { id: "a", text: "Data -> Information -> Storage -> Disposal" },
      { id: "b", text: "Information -> Knowledge -> Archiving -> Disposal" },
      { id: "c", text: "Knowledge -> Information -> Storage -> Archiving" },
      { id: "d", text: "Processing -> Analysis -> Sharing -> Archiving" },
    ],
    correctOptionId: "b",
  },
  {
    prompt:
      'A hospital stores raw MRI scan files alongside patient metadata where some records contain a nested "unit" key inside "address" and multiple objects inside a "contact" array, while other records omit "unit". How are these two assets classified?',
    options: [
      { id: "a", text: "Structured CSV files and unstructured XML documents" },
      { id: "b", text: "Unstructured BLOBs (Binary Large Objects) and semi-structured JSON" },
      { id: "c", text: "Semi-structured BLOBs and structured relational tables" },
      { id: "d", text: "Unstructured delimited text and structured JSON" },
    ],
    correctOptionId: "b",
  },
  {
    prompt:
      'A student downloads official census tables from a government open-data portal to study population growth, and also distributes an online questionnaire asking: "Are the lectures and the lecturer good?" with study-hour options 0-5, 5-10, 10-15. Which statement is completely accurate?',
    options: [
      { id: "a", text: "Census tables are primary data; the questionnaire is leading and vague." },
      {
        id: "b",
        text: "Census tables are secondary data; the questionnaire is double-barrelled and has overlapping options.",
      },
      {
        id: "c",
        text: "Both datasets are secondary data; the questionnaire suffers only from non-response bias.",
      },
      {
        id: "d",
        text: "Census tables are primary data because the student downloaded them directly; the options are mutually exclusive.",
      },
    ],
    correctOptionId: "b",
  },
  {
    prompt:
      "Examine three separate database records: (1) a 20-year-old student's age is stored as 25; (2) a product price on a website was correct last week but has not been updated after a price change; (3) two campus systems store the same course as CS101 and cs-101, causing a join to return zero rows. Which quality dimensions are violated, respectively?",
    options: [
      { id: "a", text: "Validity, Accuracy, Uniqueness" },
      { id: "b", text: "Accuracy, Timeliness, Consistency" },
      { id: "c", text: "Validity, Timeliness, Integrity" },
      { id: "d", text: "Completeness, Accuracy, Consistency" },
    ],
    correctOptionId: "b",
  },
  {
    prompt:
      "In a small sample of student ages [18, 19, 20, 21, 19, 20, 150], the IQR method flags 150 as an outlier, whereas the Z-score rule (|z| > 3) yields z ≈ 2.27 and fails to flag it. Why does the Z-score method miss 150 here?",
    options: [
      { id: "a", text: "Z-score only works on negative numbers and cannot detect high outliers." },
      {
        id: "b",
        text: "In a small sample, the extreme value inflates both the mean and the standard deviation, shrinking its own Z-score.",
      },
      { id: "c", text: "IQR uses the mean instead of quartiles, making it more sensitive to extreme values." },
      { id: "d", text: "150 is a valid age, so Z-score correctly ignores it while IQR produces a false positive." },
    ],
    correctOptionId: "b",
  },
  {
    prompt:
      "A Pandas Series Math_Score (valid range 0-100) contains [60, 70, 80, 120, np.nan]. Compare Workflow A (impute NaN with the column median before replacing 120 with np.nan) against Workflow B (replace 120 with np.nan first, then impute all NaNs with the median). What are the imputed values in Workflows A and B, respectively?",
    options: [
      { id: "a", text: "75.0 in Workflow A; 70.0 in Workflow B" },
      { id: "b", text: "70.0 in Workflow A; 75.0 in Workflow B" },
      { id: "c", text: "82.5 in Workflow A; 70.0 in Workflow B" },
      { id: "d", text: "75.0 in both workflows because the median is unaffected by 120" },
    ],
    correctOptionId: "a",
  },
  {
    prompt:
      'A transaction DataFrame cust has 5 rows: Customer 101 appears twice with amounts 200 and 250; Customer 102 appears twice with identical amount 150; Customer 103 appears once with 300. What is the output of (cust.duplicated(keep=False).sum(), cust.drop_duplicates(subset=["Customer_ID"]).shape[0])?',
    options: [
      { id: "a", text: "(1, 4)" },
      { id: "b", text: "(2, 3)" },
      { id: "c", text: "(2, 4)" },
      { id: "d", text: "(1, 3)" },
    ],
    correctOptionId: "b",
  },
  {
    prompt:
      'An analyst executes s = pd.to_numeric(pd.Series(["20", "25", "Unknown", "30"]), errors="coerce"). What is the resulting dtype of s and why?',
    options: [
      { id: "a", text: 'int64, because "Unknown" is replaced with 0.' },
      { id: "b", text: 'object, because "Unknown" remains a string.' },
      { id: "c", text: 'float64, because "Unknown" becomes NaN and NaN is a floating-point value.' },
      { id: "d", text: "A ValueError is raised and execution stops immediately." },
    ],
    correctOptionId: "c",
  },
  {
    prompt:
      'Given ages = pd.Series([18, 19, 20, 21, 22, 23, 35, 60]), an analyst runs pd.cut(ages, bins=[0, 18, 35, 60], labels=["A", "B", "C"]) with default parameters. What are the value counts for bins "A", "B", and "C", respectively?',
    options: [
      { id: "a", text: "0, 6, 2" },
      { id: "b", text: "1, 6, 1" },
      { id: "c", text: "1, 5, 2" },
      { id: "d", text: "3, 2, 3" },
    ],
    correctOptionId: "b",
  },
  {
    prompt:
      'Suppose df["Gender"] contains ["Male", "male", "FEMALE", "Female"]. Without standardizing text first, an analyst runs df["Code"] = df["Gender"].map({"Male": 0, "Female": 1}). What are the resulting values and dtype of df["Code"]?',
    options: [
      { id: "a", text: "[0, 0, 1, 1] with dtype int64" },
      { id: "b", text: '[0, "male", "FEMALE", 1] with dtype object' },
      { id: "c", text: "[0.0, NaN, NaN, 1.0] with dtype float64" },
      { id: "d", text: 'A KeyError is raised on "male"' },
    ],
    correctOptionId: "c",
  },
  {
    prompt:
      "A dataset has two numeric features: Study_Hours (range 1-10) and Income (range 20,000-80,000 with several extreme billionaire outliers). Only Study_Hours determines the binary target. Which algorithm's test accuracy is most severely degraded if scaling is omitted, and which scaler is best suited when scaling is applied?",
    options: [
      { id: "a", text: "Decision Tree; apply MinMaxScaler" },
      { id: "b", text: "K-Nearest Neighbors; apply RobustScaler" },
      { id: "c", text: "Random Forest; apply StandardScaler" },
      { id: "d", text: "K-Nearest Neighbors; apply MinMaxScaler" },
    ],
    correctOptionId: "b",
  },
  {
    prompt:
      'An analyst runs StandardScaler().fit_transform(X) on the entire dataset before calling train_test_split(X, y, test_size=0.2, stratify=y), and later fits OneHotEncoder(handle_unknown="ignore") inside a ColumnTransformer on X_train. Which statement accurately describes the outcome?',
    options: [
      {
        id: "a",
        text: "No leakage occurs because stratify=y balances the split; unseen test categories raise a ValueError.",
      },
      {
        id: "b",
        text: "Data leakage occurs during scaling because test-set statistics influenced the scaler; unseen test categories are encoded as all zeros.",
      },
      {
        id: "c",
        text: "Data leakage occurs only in OneHotEncoder; scaling before splitting is required for consistent test ranges.",
      },
      { id: "d", text: "Neither step causes leakage, and unseen test categories are dropped automatically." },
    ],
    correctOptionId: "b",
  },
];

async function main() {
  // Ensure default instructor exists
  await prisma.instructor.upsert({
    where: { id: "inst_default" },
    update: {},
    create: {
      id: "inst_default",
      email: "admin@examlock.local",
      name: "Admin Instructor",
      passwordHash: "local-dev",
    },
  });

  // Remove existing quiz with the same code if re-running this script
  await prisma.quiz.deleteMany({ where: { accessCode: ACCESS_CODE } });

  const createdQuestionIds = [];

  for (const item of questionsData) {
    const q = await prisma.question.create({
      data: {
        instructorId: "inst_default",
        subject: SUBJECT,
        type: "MCQ",
        prompt: item.prompt,
        payload: item.options,
        correctAnswer: { optionId: item.correctOptionId },
        points: 2,
      },
    });
    createdQuestionIds.push(q.id);
  }

  const quiz = await prisma.quiz.create({
    data: {
      instructorId: "inst_default",
      accessCode: ACCESS_CODE,
      title: "Data Fundamentals (AID 125) - Comprehensive Quiz",
      description:
        "Lectures 1-7: Lifecycle, Types & Formats, Collection, Quality, Cleaning, Transformation & ML Preprocessing",
      timeLimitSec: 50 * 60, // 50 minutes
      perQuestionSec: null,
      isActive: true,
      securityConfig: {
        maxStrikes: 3,
        requireFullscreen: true,
        canvasRendering: true,
        dynamicWatermark: true,
        shuffleQuestions: true,
        shuffleOptions: true,
        allowBacktrack: false,
      },
      questions: {
        create: createdQuestionIds.map((questionId, idx) => ({
          questionId,
          sortOrder: idx,
        })),
      },
    },
  });

  console.log(`Seeded ${createdQuestionIds.length} MCQs (24 total marks).`);
  console.log(`Quiz published! Access Code: ${quiz.accessCode}`);
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });