import { expect, test, type Locator, type Page } from "@playwright/test";

import { ALL_BANK } from "../../src/lib/content/exercise-bank";

/** Look up the bank answer for a displayed prompt (the mock provider serves bank items). */
function bankAnswer(prompt: string): string | null {
  const item = ALL_BANK.find((b) => b.content.prompt === prompt.trim());
  if (!item) return null;
  if ("acceptedAnswers" in item.content) return item.content.acceptedAnswers[0];
  if (item.content.type === "reading_mcq" || item.content.type === "multiple_choice") return String(item.content.correctOption);
  return null;
}

/** Listening prompts are all alike: find the answer from the exercise's audio text, read from the session API. */
async function listeningAnswer(page: Page, card: Locator): Promise<string> {
  const sessionId = page.url().split("/session/")[1];
  const view = await (await page.request.get(`/api/sessions/${sessionId}`)).json();
  const id = await card.getAttribute("data-id");
  const item = view.blocks.flatMap((b: { items: { id: string; content?: { audioText?: string } }[] }) => b.items).find((i: { id: string }) => i.id === id);
  const text: string = item.content.audioText;
  const bank = ALL_BANK.find((b) => "audioText" in b.content && b.content.audioText === text)!;
  if (bank.content.type === "listen_choice") return String(bank.content.correctOption);
  return text;
}

async function rightAnswer(page: Page, card: Locator): Promise<string> {
  const type = await card.getAttribute("data-type");
  if (type === "dictation" || type === "listen_choice") return listeningAnswer(page, card);
  return bankAnswer((await card.getByTestId("prompt").textContent())!)!;
}

async function answerCard(card: Locator, value: string) {
  const type = await card.getAttribute("data-type");
  if (type === "reading_mcq" || type === "multiple_choice" || type === "listen_choice") {
    await card.getByRole("radio").nth(Number(value)).check();
  } else {
    await card.getByLabel("Your answer").fill(value);
  }
  await card.getByRole("button", { name: /^Submit/ }).click();
  await expect(card.getByTestId("feedback").or(card.getByText("Reflection saved."))).toBeVisible();
}

test.describe.serial("learning loop in the browser", () => {
  test("onboarding creates a profile and lands on the dashboard", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/onboarding$/);
    await expect(page.getByTestId("provider-badge")).toHaveText("Mock AI mode");
    await page.getByLabel("Name").fill("Camille");
    await page.getByLabel(/exam date/).fill("2026-12-15");
    await page.getByLabel("Native and working languages").fill("Mandarin, English");
    await page.getByLabel("French experience").fill("Evening classes");
    await page.getByRole("radio", { name: /I'm intermediate/ }).check();
    await page.getByRole("button", { name: "Create my profile" }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("heading", { name: "Bonjour, Camille" })).toBeVisible();
    await expect(page.getByTestId("due-count")).toHaveText("0");
    await expect(page.getByText("Not measured yet").first()).toBeVisible();
  });

  test("a 45-minute session runs end to end", async ({ page }) => {
    await page.goto("/");
    // Placed at B1: the path's next lesson is the first B2 lesson.
    await expect(page.getByTestId("path-card")).toContainText("B2");
    await page.getByRole("radio", { name: "45 min" }).click();
    await page.getByRole("button", { name: "Start today's session" }).click();
    await expect(page).toHaveURL(/\/session\//);
    await expect(page.getByRole("heading", { name: "45-minute session" })).toBeVisible();
    await expect(page.getByTestId("lesson-block")).toBeVisible();
    await expect(page.locator('[data-block="targeted_drill"]')).toBeVisible();
    await expect(page.locator('[data-block="writing"]')).toBeVisible();

    const cards = page.getByTestId("exercise");
    const count = await cards.count();
    expect(count).toBeGreaterThanOrEqual(10);
    let wrongDone = false;

    for (let i = 0; i < count; i++) {
      const card = cards.nth(i);
      const type = (await card.getAttribute("data-type"))!;
      const prompt = (await card.getByTestId("prompt").textContent())!;

      if (type === "short_writing") {
        const min = Number((await card.textContent())!.match(/(\d+)–\d+ words/)![1]);
        const filler = Array.from({ length: min }, () => "beaucoup").join(" ");
        const text = `Samedi, je suis travaillé au bureau. ${filler}.`;
        await card.getByLabel("Your answer").fill(text);
        await expect(card.getByTestId("word-count")).toContainText(`${min + 6} words`);
        await card.getByRole("button", { name: "Submit" }).click();
        // Self-correction: the error is pointed out with a hint, the correction is withheld.
        await expect(card.getByRole("button", { name: "Show corrections" })).toBeVisible();
        await expect(card.getByTestId("verdict")).toHaveText("1 thing to fix");
        await expect(card.getByText("Hint:", { exact: false })).toBeVisible();
        await expect(card.getByText("j'ai travaillé")).toHaveCount(0);
        await card.getByLabel("Your answer").fill(text.replace("je suis travaillé", "j'ai travaillé"));
        await card.getByRole("button", { name: "Submit revision" }).click();
        await expect(card.getByTestId("verdict")).toHaveText("No language errors found");
        await expect(card.getByText("Revision", { exact: true })).toBeVisible();
        continue;
      }
      if (type === "reflection") {
        await answerCard(card, "J'ai appris le passé composé aujourd'hui.");
        continue;
      }

      const listening = type === "dictation" || type === "listen_choice";
      const answer = listening ? await listeningAnswer(page, card) : bankAnswer(prompt);
      if (!wrongDone && !listening && type !== "reading_mcq" && type !== "multiple_choice") {
        await answerCard(card, "je ne sais pas");
        await expect(card.getByTestId("verdict")).toHaveText("Not quite");
        await expect(card.getByText("Expected:")).toBeVisible();
        wrongDone = true;
      } else {
        expect(answer, `bank answer for "${prompt}"`).not.toBeNull();
        await answerCard(card, answer!);
        await expect(card.getByTestId("verdict")).toHaveText("Correct");
      }
      await expect(card).toHaveAttribute("data-status", "done");
    }

    await expect(page.getByTestId("session-complete")).toBeVisible();
    await expect(page.getByTestId("progress")).toHaveText(`${count}/${count} done`);
  });

  test("mistakes appear in the error library", async ({ page }) => {
    await page.goto("/errors");
    const rows = page.getByTestId("error-row");
    await expect(rows).toHaveCount(2);
    await expect(page.getByText("je suis travaillé", { exact: true })).toBeVisible();
    await page.getByRole("link", { name: "Mastered" }).click();
    await expect(page.getByText("No errors here yet.")).toBeVisible();
  });

  test("due corrections can be reviewed", async ({ page }) => {
    await page.goto("/");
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
  });

  test("the profile can be edited without losing progress", async ({ page }) => {
    await page.goto("/onboarding");
    await expect(page.getByRole("heading", { name: "Your profile" })).toBeVisible();
    await expect(page.getByLabel("Name")).toHaveValue("Camille");
    await page.getByLabel("Name").fill("Camille L.");
    await page.getByRole("button", { name: "Save profile" }).click();
    await expect(page.getByRole("heading", { name: "Bonjour, Camille L." })).toBeVisible();
    await page.goto("/progress");
    await expect(page.getByText("Sessions completed").locator("..")).toContainText("1");
  });

  test("a session can be ended early and replaced", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("radio", { name: "15 min" }).click();
    await page.getByRole("button", { name: "Start today's session" }).click();
    await expect(page.getByRole("heading", { name: "15-minute session" })).toBeVisible();
    await page.getByRole("button", { name: "End session early" }).click();
    await expect(page.getByText("This session was ended early.")).toBeVisible();
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Start today's session" })).toBeVisible();
  });

  test("layout works on a phone-width screen", async ({ page }: { page: Page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto("/progress");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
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

test.describe("TCF writing practice", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  const words = (n: number) => Array.from({ length: n }, (_, i) => (i % 12 === 11 ? "ensuite." : "Bonjour")).join(" ");

  test("a short text is rated « A1 non atteint »; a full one gets a rubric range and NCLC", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("guest-start").click();
    await expect(page).toHaveURL(/\/onboarding$/);
    await page.getByLabel("Name").fill("Léa");
    await page.getByLabel("Native and working languages").fill("Mandarin");
    await page.getByLabel("French experience").fill("Self-study");
    await page.getByRole("button", { name: "Create my profile" }).click();
    await expect(page.getByRole("heading", { name: "Bonjour, Léa" })).toBeVisible();

    await page.getByRole("link", { name: "Writing", exact: true }).click();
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
    await page.getByLabel("Name").fill("Noé");
    await page.getByLabel("Native and working languages").fill("English");
    await page.getByLabel("French experience").fill("Beginner");
    await page.getByRole("button", { name: "Create my profile" }).click();
    await expect(page.getByRole("heading", { name: "Bonjour, Noé" })).toBeVisible();

    // Slow the planning call down so the progress status is observable (the mock plans instantly).
    await page.route("**/api/sessions/plan", async (route) => {
      await new Promise((r) => setTimeout(r, 1500));
      await route.continue();
    });
    await page.getByRole("button", { name: "Start today's session" }).click();
    await expect(page.getByTestId("planning-status")).toContainText("Choosing what to practice");
    await expect(page).toHaveURL(/\/session\//);

    // The footer report form sends the page path along with the message.
    await page.getByRole("button", { name: "Report a problem" }).click();
    await page.getByLabel("What kind of problem?").selectOption("idea");
    await page.getByLabel("What happened?").fill("Please add a dark mode.");
    await page.getByRole("button", { name: "Send report" }).click();
    await expect(page.getByText("Thanks, your report was sent.")).toBeVisible();

    await page.getByTestId("account-link").click();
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

  test("starts at lesson 1, reads it, practises it, and moves along the path", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("guest-start").click();
    await page.getByLabel("Name").fill("Sami");
    await page.getByLabel("Native and working languages").fill("Arabic");
    await page.getByLabel("French experience").fill("None");
    await expect(page.getByRole("radio", { name: /I'm new to French/ })).toBeChecked();
    await page.getByRole("button", { name: "Create my profile" }).click();
    await expect(page.getByTestId("path-card")).toContainText("Next lesson: Les sons et l'écriture");

    await page.getByRole("link", { name: "Learn", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Learning path" })).toBeVisible();
    await expect(page.getByTestId("path-level")).toHaveCount(4);
    await expect(page.getByTestId("path-lesson").filter({ hasText: "Les sons et l'écriture" })).toHaveAttribute("data-status", "next");
    await page.getByRole("link", { name: "Preview" }).click();
    await expect(page.getByRole("heading", { name: "Les sons et l'écriture", level: 1 })).toBeVisible();
    await expect(page.getByText("Common letter groups")).toBeVisible();

    await page.goto("/");
    await page.getByRole("radio", { name: "15 min" }).click();
    await page.getByRole("button", { name: "Start today's session" }).click();
    await expect(page.getByTestId("lesson-block")).toBeVisible();
    await expect(page.getByTestId("lesson-content")).toContainText("silent");
    const cards = page.getByTestId("exercise");
    const count = await cards.count();
    expect(count).toBeGreaterThanOrEqual(5);
    for (let i = 0; i < count; i++) {
      const card = cards.nth(i);
      await answerCard(card, await rightAnswer(page, card));
      await expect(card.getByTestId("verdict")).toHaveText("Correct");
      await expect(card.getByTestId("explanation")).toBeVisible();
    }
    await expect(page.getByTestId("session-complete")).toBeVisible();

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

  test("a beginner learns new words with flashcards and the queue empties", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("guest-start").click();
    await page.getByLabel("Name").fill("Ana");
    await page.getByLabel("Native and working languages").fill("Spanish");
    await page.getByLabel("French experience").fill("None");
    await page.getByRole("button", { name: "Create my profile" }).click();
    await expect(page.getByTestId("words-card")).toContainText("No words due");

    await page.getByRole("link", { name: "Words", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Words" })).toBeVisible();
    await expect(page.getByTestId("words-level")).toHaveCount(4);
    await page.getByTestId("learn-words").click();
    const card = page.getByTestId("word-card");
    await expect(card).toBeVisible();
    for (let i = 0; i < 10; i++) {
      await expect(card.getByTestId("word")).not.toBeEmpty();
      await card.getByRole("button", { name: "Show meaning" }).click();
      await expect(card.getByTestId("gloss")).not.toBeEmpty();
      await card.getByRole("button", { name: "Good" }).click();
    }
    await expect(page.getByText("Round finished: 10 reviewed.")).toBeVisible();
    await expect(page.getByTestId("words-total")).toHaveText("10");
    await expect(page.getByTestId("words-due")).toHaveText("0");
    await page.goto("/credits");
    await expect(page.getByRole("link", { name: "Lingua Libre (Wikimedia France)" })).toBeVisible();
  });
});
