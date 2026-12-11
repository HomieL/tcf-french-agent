import { expect, test, type Locator, type Page } from "@playwright/test";

import { ALL_BANK } from "../../src/lib/content/exercise-bank";

type PublicContent = { prompt: string; options?: string[]; audioText?: string };

/**
 * The bank answer for the exercise on screen. Several items share a prompt ("Which sentence is correct?",
 * "Write the sentence you hear."), so the item is matched on prompt plus options or audio text, read from the
 * session API.
 */
async function apiAnswer(page: Page, card: Locator): Promise<string | null> {
  const sessionId = page.url().split("/session/")[1];
  const view = await (await page.request.get(`/api/sessions/${sessionId}`)).json();
  const id = await card.getAttribute("data-id");
  const item = view.blocks.flatMap((b: { items: { id: string; content?: PublicContent }[] }) => b.items).find((i: { id: string }) => i.id === id);
  const c: PublicContent = item.content;
  const same = (a?: string[], b?: string[]) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  const bank = ALL_BANK.find((b) => {
    const bc = b.content as PublicContent;
    return bc.prompt === c.prompt && same(bc.options, c.options) && (bc.audioText ?? null) === (c.audioText ?? null);
  });
  if (!bank) return null;
  if ("correctOption" in bank.content) return String(bank.content.correctOption);
  if ("acceptedAnswers" in bank.content) return bank.content.acceptedAnswers[0];
  return null;
}

const rightAnswer = async (page: Page, card: Locator) => (await apiAnswer(page, card))!;

async function answerCard(card: Locator, value: string) {
  const type = await card.getAttribute("data-type");
  if (type === "reading_mcq" || type === "multiple_choice" || type === "listen_choice") {
    await card.locator(".tile").nth(Number(value)).click();
  } else {
    await card.getByLabel("Your answer").fill(value);
  }
  await card.getByRole("button", { name: /^(Check|Submit revision)$/ }).click();
  await expect(card.getByTestId("feedback").or(card.getByTestId("retry-result")).or(card.getByText("Reflection saved."))).toBeVisible();
}

/** The three onboarding steps: starting level, daily time (+ exam date), about you. */
async function onboard(page: Page, opts: { name: string; languages: string; level?: RegExp; examDate?: string; experience?: string }) {
  await expect(page).toHaveURL(/\/onboarding$/);
  if (opts.level) await page.locator("label").filter({ hasText: opts.level }).click();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  if (opts.examDate) await page.getByLabel(/exam date/).fill(opts.examDate);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByLabel("Name").fill(opts.name);
  await page.getByLabel("Native and working languages").fill(opts.languages);
  if (opts.experience) {
    await page.getByText("Add details about your French").click();
    await page.getByLabel("French experience").fill(opts.experience);
  }
  await page.getByRole("button", { name: /Create my profile/ }).click();
  await expect(page.getByRole("heading", { name: `Bonjour, ${opts.name}` })).toBeVisible();
}

/**
 * Walks a focus-mode session: lesson cards (Continue), then each item one at a time until the summary.
 * `answer` decides what to type for each exercise; it returns the number of exercises answered.
 */
async function runSession(page: Page, answer: (card: Locator, type: string) => Promise<void>): Promise<number> {
  let exercises = 0;
  for (let guard = 0; guard < 80; guard++) {
    if (await page.getByTestId("session-summary").isVisible()) return exercises;
    const lesson = page.getByTestId("lesson-step");
    if (await lesson.isVisible()) {
      await lesson.getByTestId("continue").click();
      continue;
    }
    const card = page.getByTestId("exercise");
    if (await card.isVisible()) {
      const type = (await card.getAttribute("data-type"))!;
      if ((await card.getAttribute("data-status")) === "open") {
        await answer(card, type);
        exercises++;
      }
      await card.getByTestId("continue").click();
      continue;
    }
    await page.waitForTimeout(100);
  }
  throw new Error("session did not reach its summary");
}

test.describe.serial("learning loop in the browser", () => {
  test("onboarding creates a profile and lands on the dashboard", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("provider-badge")).toHaveText("Mock AI mode");
    await onboard(page, { name: "Camille", languages: "Mandarin, English", level: /I'm intermediate/, examDate: "2026-12-15", experience: "Evening classes" });
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByTestId("streak")).toContainText("0 days");
    await expect(page.getByTestId("today")).toContainText("Today's plan");
  });

  test("a 45-minute session runs end to end, one step at a time", async ({ page }) => {
    await page.goto("/");
    // Placed at B1: the path's next lesson is the first B2 lesson.
    await expect(page.getByTestId("path-card")).toContainText("B2");
    await page.getByRole("radio", { name: "45 min" }).click();
    await page.getByTestId("start-session").click();
    await expect(page).toHaveURL(/\/session\//);
    await expect(page.getByRole("heading", { name: "45-minute session" })).toBeAttached();
    // Focus mode: no app navigation, the lesson comes first as short cards.
    await expect(page.getByTestId("side-nav")).toHaveCount(0);
    // Desktop: a side panel shows the session outline next to the exercise.
    await expect(page.getByTestId("session-outline")).toBeVisible();
    await expect(page.getByTestId("lesson-step")).toBeVisible();

    let wrongDone = false;
    const seen = new Set<string>();
    const answered = await runSession(page, async (card, type) => {
      seen.add((await page.getByTestId("block").getAttribute("data-block"))!);
      const prompt = (await card.getByTestId("prompt").textContent())!;
      if (type === "short_writing") {
        const min = Number((await card.textContent())!.match(/(\d+)–\d+ words/)![1]);
        const filler = Array.from({ length: min }, () => "beaucoup").join(" ");
        const text = `Samedi, je suis travaillé au bureau. ${filler}.`;
        await card.getByLabel("Your answer").fill(text);
        await expect(card.getByTestId("word-count")).toContainText(`${min + 6} words`);
        await card.getByRole("button", { name: "Check" }).click();
        // Self-correction: the error is pointed out with a hint, the correction is withheld.
        await expect(card.getByRole("button", { name: "Show corrections" })).toBeVisible();
        await expect(card.getByTestId("verdict")).toHaveText("1 thing to fix");
        await expect(card.getByText("Hint:", { exact: false })).toBeVisible();
        await expect(card.getByText("j'ai travaillé")).toHaveCount(0);
        await card.getByLabel("Your answer").fill(text.replace("je suis travaillé", "j'ai travaillé"));
        await card.getByRole("button", { name: "Submit revision" }).click();
        await expect(card.getByTestId("verdict")).toHaveText("No language errors found");
        await expect(card.getByText("Revision", { exact: true })).toBeVisible();
        return;
      }
      if (type === "reflection") {
        await answerCard(card, "J'ai appris le passé composé aujourd'hui.");
        return;
      }
      const listening = type === "dictation" || type === "listen_choice";
      const answer = await apiAnswer(page, card);
      if (!wrongDone && !listening && type !== "reading_mcq" && type !== "multiple_choice") {
        await answerCard(card, "je ne sais pas");
        await expect(card.getByTestId("verdict")).toHaveText("Not quite");
        await expect(card.getByText("Expected:")).toBeVisible();
        // A wrong written answer is compared word by word with the closest right answer, and the offline
        // grader (the e2e runs without a model) says so instead of posing as AI.
        await expect(card.getByTestId("answer-diff")).toContainText("You wrote:");
        await expect(card.getByText("No AI: compared with the answer key")).toBeVisible();
        wrongDone = true;
      } else {
        expect(answer, `bank answer for "${prompt}"`).not.toBeNull();
        await answerCard(card, answer!);
        await expect(card.getByTestId("verdict")).toHaveText("Correct");
      }
      await expect(card).toHaveAttribute("data-status", "done");
    });

    expect(answered).toBeGreaterThanOrEqual(10);
    for (const b of ["lesson", "targeted_drill", "writing"]) expect(seen, b).toContain(b);
    await expect(page.getByTestId("session-complete")).toBeVisible();
    await expect(page.getByTestId("progress")).toHaveText(`${answered}/${answered} done`);
  });

  test("mistakes appear in the error library", async ({ page }) => {
    await page.goto("/errors");
    const rows = page.getByTestId("error-row");
    await expect(rows).toHaveCount(2);
    await expect(page.getByText("je suis travaillé", { exact: true })).toBeVisible();
    await page.getByRole("link", { name: "Mastered" }).click();
    await expect(page.getByText("No errors here yet.")).toBeVisible();
  });

  test("due corrections can be reviewed from Practice", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("Review 2 past mistakes")).toBeVisible();
    await page.getByRole("link", { name: /^Practice/ }).click();
    await expect(page.getByTestId("due-count")).toHaveText("2");
    await page.getByRole("link", { name: "Review now" }).click();
    await expect(page).toHaveURL(/\/reviews$/);

    for (let i = 0; i < 2; i++) {
      const card = page.getByTestId("review");
      const prompt = (await card.getByTestId("prompt").textContent())!;
      if (prompt.includes("je suis travaillé")) {
        await card.getByLabel("Your answer").fill(prompt.replace("je suis travaillé", "j'ai travaillé"));
        await card.getByRole("button", { name: "Check" }).click();
        await expect(card.getByTestId("verdict")).toHaveText("Correct");
      } else {
        // The failed drill item is retried as the original exercise.
        await expect(card.getByText(/You got this wrong before/)).toBeVisible();
        await card.getByLabel("Your answer").fill("je ne sais toujours pas");
        await card.getByRole("button", { name: "Check" }).click();
        await expect(card.getByTestId("verdict")).toHaveText("Not quite");
      }
      await expect(card.getByText("Correct form:")).toBeVisible();
      await expect(card.getByText(/Next review in/)).toBeVisible();
      await page.getByRole("button", { name: /^(Next|Finish)$/ }).click();
    }
    await expect(page.getByTestId("reviews-empty")).toContainText("All caught up.");
  });

  test("progress shows estimates with ranges and AI telemetry", async ({ page }) => {
    await page.goto("/progress");
    await expect(page.getByRole("heading", { name: "Progress" })).toBeVisible();
    await expect(page.getByTestId("concept-row").first()).toBeVisible();
    await expect(page.getByTestId("telemetry-row").filter({ hasText: "Response analysis" })).toBeVisible();
    await expect(page.getByTestId("telemetry-row").filter({ hasText: "Exercise generation" })).toBeVisible();
    await expect(page.getByText("Not measured yet").first()).toBeVisible();
  });

  test("the profile can be edited without losing progress", async ({ page }) => {
    await page.goto("/onboarding");
    await expect(page.getByRole("heading", { name: "Your profile" })).toBeVisible();
    await expect(page.getByLabel("Name")).toHaveValue("Camille");
    await page.getByLabel("Name").fill("Camille L.");
    await page.getByRole("button", { name: "Save profile" }).click();
    await expect(page.getByRole("heading", { name: "Bonjour, Camille L." })).toBeVisible();
    await expect(page.getByTestId("streak")).toContainText("1 day");
    await page.goto("/progress");
    await expect(page.getByText("Sessions completed").locator("..")).toContainText("1");
  });

  test("a session can be ended early and replaced", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("radio", { name: "15 min" }).click();
    await page.getByTestId("start-session").click();
    await expect(page.getByRole("heading", { name: "15-minute session" })).toBeAttached();
    await page.getByRole("button", { name: "End session early" }).click();
    await expect(page.getByText("This session was ended early.")).toBeVisible();
    await page.goto("/");
    await expect(page.getByTestId("start-session")).toBeVisible();
  });

  test("layout works on a phone-width screen", async ({ page }: { page: Page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    for (const path of ["/", "/progress", "/learn", "/words", "/practice"]) {
      await page.goto(path);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, path).toBeLessThanOrEqual(0);
    }
    // Phones get the bottom tab bar instead of the top links.
    await expect(page.getByTestId("bottom-nav")).toBeVisible();
    await expect(page.getByTestId("side-nav")).toBeHidden();
  });

  test("a guest can save progress by creating an account", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("save-progress").click();
    await expect(page.getByRole("heading", { name: "Save your progress" })).toBeVisible();
    await expect(page.getByText("Your guest progress will be saved to your new account.")).toBeVisible();
    await page.getByLabel("Name").fill("Camille");
    await page.getByLabel("Email").fill(`camille-${Date.now()}@example.com`);
    await page.getByLabel("Password").fill("correct-horse-1");
    await page.getByRole("button", { name: "Create account" }).last().click();
    await expect(page.getByRole("heading", { name: "Bonjour, Camille" })).toBeVisible();
    await expect(page.getByTestId("save-progress")).toHaveCount(0);
    await page.goto("/errors?status=all");
    await expect(page.getByTestId("error-row").first()).toBeVisible();
  });
});

test.describe("signed-out visitor", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("sees the landing page and can start as a guest without signing up", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("remembers what you got wrong");
    await expect(page.getByRole("link", { name: "Today" })).toHaveCount(0);
    await page.getByTestId("guest-start").click();
    await expect(page).toHaveURL(/\/onboarding$/);
    await expect(page.getByTestId("save-progress")).toBeVisible();
  });

  test("is sent to the landing page from app pages", async ({ page }) => {
    await page.goto("/progress");
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByTestId("guest-start")).toBeVisible();
  });
});

test.describe("offline grading", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("a mistake the French dictionary can prove is explained without AI", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("guest-start").click();
    await onboard(page, { name: "Hugo", languages: "English", level: /I'm intermediate/ });
    await page.getByTestId("start-session").click();
    await expect(page).toHaveURL(/\/session\//);

    const TEXT = ["translation", "fill_blank", "sentence_correction"];
    for (let guard = 0; guard < 80; guard++) {
      if (await page.getByTestId("session-summary").isVisible()) throw new Error("no item with an accented answer");
      const lesson = page.getByTestId("lesson-step");
      if (await lesson.isVisible()) {
        await lesson.getByTestId("continue").click();
        continue;
      }
      const card = page.getByTestId("exercise");
      if (!(await card.isVisible())) {
        await page.waitForTimeout(100);
        continue;
      }
      const type = (await card.getAttribute("data-type"))!;
      const answer = await apiAnswer(page, card);
      if ((await card.getAttribute("data-status")) === "open") {
        if (answer && TEXT.includes(type) && /[éèêàùâîôûç]/.test(answer)) {
          // The same answer without its accents: explained from the answer key and the dictionary, no model call.
          await answerCard(card, answer.normalize("NFD").replace(/\p{Diacritic}/gu, ""));
          await expect(card.getByTestId("verdict")).toHaveText("Not quite");
          await expect(card.getByText("No AI: answer key + French dictionary")).toBeVisible();
          await expect(card.getByText(/accent/).first()).toBeVisible();
          return;
        }
        if (type === "short_writing") await answerCard(card, "Samedi, je suis allé au marché avec mes amis et nous avons mangé.");
        else await answerCard(card, answer ?? "je ne sais pas");
      }
      await card.getByTestId("continue").click();
    }
    throw new Error("session did not reach an accented item");
  });
});

test.describe("TCF writing practice", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  const words = (n: number) => Array.from({ length: n }, (_, i) => (i % 12 === 11 ? "ensuite." : "Bonjour")).join(" ");

  test("a short text is rated « A1 non atteint »; a full one gets a rubric range and NCLC", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("guest-start").click();
    await onboard(page, { name: "Léa", languages: "Mandarin" });

    await page.getByRole("link", { name: /^Practice/ }).click();
    await page.getByTestId("writing-card").click();
    await expect(page.getByRole("heading", { name: "TCF writing practice" })).toBeVisible();
    await expect(page.getByText("60–120 words")).toBeVisible();

    await page.getByTestId("start-t1-nouveau-voisin").click();
    await expect(page.getByRole("heading", { name: "Invite a new neighbour" })).toBeVisible();
    await page.getByLabel("Your text").fill(words(20));
    await expect(page.getByTestId("word-count")).toHaveText("20 / 60–120 words");
    await expect(page.getByText(/may rate this task « A1 non atteint »/)).toBeVisible();
    await page.getByRole("button", { name: "Submit for assessment" }).click();
    await expect(page.getByTestId("writing-result")).toContainText("« A1 non atteint »");
    await expect(page.getByText("No AI assessment was run.")).toBeVisible();

    await page.getByRole("link", { name: "Back to writing tasks" }).click();
    await page.getByTestId("start-t1-conseils-visite").click();
    await page.getByLabel("Your text").fill(words(72));
    await page.getByRole("button", { name: "Submit for assessment" }).click();
    await expect(page.getByTestId("score-range")).toContainText("/20");
    await expect(page.getByTestId("nclc-range")).toContainText("NCLC");
    await expect(page.getByText("Have a teacher check this one")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Rubric" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Language corrections" })).toBeVisible();

    // Wrong feedback can be reported right under the corrections, tied to that answer.
    await page.getByRole("button", { name: "Report wrong feedback" }).first().click();
    await page.getByLabel("What is wrong with this feedback?").fill("This correction changed a word I used correctly.");
    await page.getByRole("button", { name: "Send report" }).click();
    await expect(page.getByText("Thanks, your report was sent.")).toBeVisible();

    // Reloading shows the saved result, not a blank editor.
    await page.reload();
    await expect(page.getByTestId("score-range")).toBeVisible();

    await page.goto("/writing");
    await expect(page.getByTestId("writing-history").getByRole("listitem")).toHaveCount(2);
    await expect(page.getByTestId("writing-history")).toContainText("A1 non atteint");
  });
});

test.describe("account basics", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("the privacy page is public and linked from every page", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: "Privacy" }).click();
    await expect(page.getByRole("heading", { name: "Privacy", level: 1 })).toBeVisible();
    await expect(page.getByText("Nothing you write is ever sent to Gemini.")).toBeVisible();
  });

  test("a guest sees planning progress, can export their data, and can delete it", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("guest-start").click();
    await onboard(page, { name: "Noé", languages: "English" });

    // Slow the planning call down so the progress status is observable (the mock plans instantly).
    await page.route("**/api/sessions/plan", async (route) => {
      await new Promise((r) => setTimeout(r, 1500));
      await route.continue();
    });
    await page.getByTestId("start-session").click();
    await expect(page.getByTestId("planning-status")).toContainText("Choosing what to practice");
    await expect(page).toHaveURL(/\/session\//);

    // Problems can be reported from inside the focus view; the page path goes along.
    await page.getByRole("button", { name: "Report a problem" }).click();
    await page.getByLabel("What kind of problem?").selectOption("idea");
    await page.getByLabel("What happened?").fill("Please add a dark mode.");
    await page.getByRole("button", { name: "Send report" }).click();
    await expect(page.getByText("Thanks, your report was sent.")).toBeVisible();

    await page.goto("/account");
    await expect(page.getByRole("heading", { name: "Your account" })).toBeVisible();
    const exported = await page.request.get("/api/account/export");
    expect(exported.headers()["content-disposition"]).toContain("attachment");
    const data = await exported.json();
    expect(data.profile.displayName).toBe("Noé");
    expect(data.sessions).toHaveLength(1);
    expect(data.lessonProgress).toEqual([expect.objectContaining({ lessonKey: "a1_sons_ecrits", status: "introduced" })]);
    expect(data.feedbackReports).toEqual([expect.objectContaining({ kind: "idea", message: "Please add a dark mode." })]);
    expect(data.feedbackReports[0].pagePath).toMatch(/^\/session\//);

    await expect(page.getByTestId("delete-account")).toBeDisabled();
    await page.getByLabel(/I understand this permanently deletes/).check();
    await page.getByTestId("delete-account").click();
    await expect(page.getByTestId("guest-start")).toBeVisible();
    expect((await page.request.get("/api/profile")).status()).toBe(401);
  });
});

test.describe("learning path for a complete beginner", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("starts at lesson 1, learns it card by card, practises it, and moves along the path", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("guest-start").click();
    await expect(page.locator("label").filter({ hasText: /I'm new to French/ }).locator("input")).toBeChecked();
    await onboard(page, { name: "Sami", languages: "Arabic" });
    await expect(page.getByTestId("path-card")).toContainText("Next lesson: Les sons et l'écriture");

    await page.getByRole("link", { name: /^Path/ }).click();
    await expect(page.getByRole("heading", { name: "Your path" })).toBeVisible();
    await expect(page.getByTestId("path-level")).toHaveCount(4);
    await expect(page.getByTestId("path-lesson").filter({ hasText: "Les sons et l'écriture" })).toHaveAttribute("data-status", "next");
    await page.getByRole("link", { name: "Preview" }).click();
    await expect(page.getByRole("heading", { name: "Les sons et l'écriture", level: 1 })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Common letter groups" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "On this page" })).toContainText("Is the final consonant heard?");

    await page.goto("/");
    await page.getByRole("radio", { name: "15 min" }).click();
    await page.getByTestId("start-session").click();
    await expect(page.getByTestId("lesson-step")).toHaveAttribute("data-part", "intro");
    // The overview lists the rules by title, and marks the ones with a quick check.
    await expect(page.getByTestId("lesson-overview")).toContainText("Is the final consonant heard?");
    await expect(page.getByTestId("lesson-overview")).toContainText("quick check");
    await page.getByTestId("continue").click();
    await expect(page.getByTestId("lesson-step")).toHaveAttribute("data-part", "explain");
    // Each rule is a card with its own heading; French in it is marked as French, examples as bullets.
    await expect(page.getByTestId("rule").getByRole("heading", { level: 2 })).toHaveText("Is French spelling predictable?");
    await page.getByTestId("continue").click();
    await expect(page.getByTestId("rule").locator('[lang="fr"]').first()).toBeVisible();
    await expect(page.getByTestId("rule-list").first()).toBeVisible();
    // The outline names questions by their prompt; the quick check is still in the quiz list.
    await expect(page.getByTestId("session-outline")).toContainText("is the last letter pronounced?");
    // A quick check opens under the rule, is graded there, and can be collapsed again.
    await page.getByTestId("open-check").click();
    const check = page.getByTestId("quick-check").getByTestId("exercise");
    await expect(check.getByText("Choose the answer")).toBeHidden();
    await answerCard(check, await rightAnswer(page, check));
    await expect(check.getByTestId("verdict")).toHaveText("Correct");
    await expect(page.getByTestId("session-outline")).not.toContainText("is the last letter pronounced?");
    await page.getByTestId("open-check").click();
    await expect(check).toBeHidden();
    await expect(page.getByTestId("open-check")).toHaveAttribute("aria-expanded", "false");
    // Back returns to the previous card; coming back, the answered check is still shown.
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(page.getByTestId("rule").getByRole("heading", { level: 2 })).toHaveText("Is French spelling predictable?");
    await page.getByTestId("continue").click();
    await page.getByTestId("open-check").click();
    await expect(page.getByTestId("quick-check").getByTestId("verdict")).toHaveText("Correct");

    // Read to the end of the lesson and answer the first quiz question.
    while (await page.getByTestId("lesson-step").isVisible()) await page.getByTestId("continue").click();
    const first = page.getByTestId("exercise");
    await expect(page.getByTestId("block")).toContainText("Final quiz");
    // A1: no French instruction to puzzle over, the English label says what to do.
    await expect(first.getByText(/Choisissez|Complétez/)).toHaveCount(0);
    // A wrong answer can be tried again at once (graded here, not recorded), until it is right.
    const right = await rightAnswer(page, first);
    const isChoice = /choice|mcq/.test((await first.getAttribute("data-type"))!);
    const wrong = isChoice ? String((Number(right) + 1) % (await first.locator(".tile").count())) : "zzz";
    await answerCard(first, wrong);
    await expect(first.getByTestId("verdict")).toHaveText("Not quite");
    await first.getByTestId("try-again").click();
    await answerCard(first, wrong);
    await expect(first.getByTestId("retry-result")).toContainText("Not yet");
    await first.getByTestId("try-again").click();
    await answerCard(first, right);
    await expect(first.getByTestId("retry-result")).toContainText("Right this time");
    // Reopening mid-quiz resumes on the next question, and the lesson's cards are still there to look back at.
    await page.reload();
    await expect(page.getByTestId("exercise")).toHaveAttribute("data-status", "open");
    await expect(page.getByTestId("session-outline")).toContainText("Is French spelling predictable?");
    await page.getByTestId("session-outline").getByRole("button", { name: /Is French spelling predictable/ }).click();
    await expect(page.getByTestId("rule").getByRole("heading", { level: 2 })).toHaveText("Is French spelling predictable?");
    await page.getByTestId("session-outline").getByRole("button", { name: /Words and phrases/ }).click();

    const answered = await runSession(page, async (card) => {
      await answerCard(card, await rightAnswer(page, card));
      await expect(card.getByTestId("verdict")).toHaveText("Correct");
      if ((await card.getAttribute("data-type"))?.includes("choice")) {
        // Choice items keep their options on screen, the right one marked.
        await expect(card.getByTestId("answered-options")).toBeVisible();
      }
      await expect(card.getByTestId("explanation")).toBeVisible();
      // The lesson stays one click away while practising (side panel tab on desktop).
      if (!(await page.getByTestId("lesson-notes").isVisible())) {
        await page.getByTestId("side-notes-tab").click();
        await expect(page.getByTestId("lesson-notes")).toContainText("Common letter groups");
        await page.getByTestId("side-outline-tab").click();
      }
    });
    // The quick check answered on its card is not asked again: the quiz holds the other questions.
    // The first quiz question was missed (the retry is not scored), so one of them is wrong.
    expect(answered).toBeGreaterThanOrEqual(5);
    await expect(page.getByTestId("session-complete")).toBeVisible();
    await expect(page.getByTestId("session-summary")).toContainText(`${answered + 1}/${answered + 2}`);
    // The summary offers a round on what was missed.
    await page.getByTestId("retry-missed").click();
    await expect(page.getByTestId("block")).toHaveText("Try again · Question 1 of 1");
    const again = page.getByTestId("exercise");
    await expect(again).toHaveAttribute("data-retry", "on");
    await answerCard(again, await rightAnswer(page, again));
    await expect(again.getByTestId("retry-result")).toContainText("Right this time");
    await again.getByTestId("continue").click();
    await expect(page.getByTestId("session-summary")).toBeVisible();
    // No reflection step: an optional one-line note, shown on Today next time.
    await page.getByLabel(/Anything to remember for next time/).fill("Nasal vowels are still hard");
    await page.getByTestId("session-note").getByRole("button", { name: "Save" }).click();
    await expect(page.getByTestId("session-note")).toContainText("Saved");
    await page.goto("/");
    await expect(page.getByTestId("last-note")).toContainText("Nasal vowels are still hard");

    await page.goto("/learn");
    await expect(page.getByTestId("path-lesson").filter({ hasText: "Les sons et l'écriture" })).toHaveAttribute("data-status", "completed");
    await expect(page.getByTestId("path-lesson").filter({ hasText: "Saluer et prendre congé" })).toHaveAttribute("data-status", "next");
    // Locked lessons cannot be opened.
    await page.goto("/learn/a1_etre");
    await expect(page).toHaveURL(/\/learn$/);
  });
});

test.describe("words", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("a beginner learns new words with flashcards, using the keyboard, and the queue empties", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("guest-start").click();
    await onboard(page, { name: "Ana", languages: "Spanish" });
    await expect(page.getByTestId("words-card")).toContainText("No words due");

    await page.getByRole("link", { name: /^Words/ }).click();
    await expect(page.getByRole("heading", { name: "Words" })).toBeVisible();
    await expect(page.getByTestId("words-level")).toHaveCount(4);
    await page.getByTestId("learn-words").click();
    const card = page.getByTestId("word-card");
    await expect(card).toBeVisible();
    for (let i = 0; i < 10; i++) {
      await expect(card.getByTestId("word")).not.toBeEmpty();
      if (i % 2 === 0) {
        await card.getByRole("button", { name: "Show meaning" }).click();
        await expect(card.getByTestId("gloss")).not.toBeEmpty();
        await card.getByRole("button", { name: /^Good/ }).click();
      } else {
        // Keyboard: Space reveals, 3 rates "Good".
        await page.keyboard.press("Space");
        await expect(card.getByTestId("gloss")).not.toBeEmpty();
        await page.keyboard.press("3");
      }
    }
    await expect(page.getByText("Round finished: 10 reviewed.")).toBeVisible();
    await page.getByRole("button", { name: /^Done/ }).click();
    await expect(page.getByTestId("words-total")).toHaveText("10");
    await expect(page.getByTestId("words-due")).toHaveText("0");
    await page.goto("/credits");
    await expect(page.getByRole("link", { name: "Lingua Libre (Wikimedia France)" })).toBeVisible();
  });
});
