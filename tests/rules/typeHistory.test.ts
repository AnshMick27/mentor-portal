import { assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { getDocs, type Firestore } from "firebase/firestore";
import { describe, it } from "vitest";
import { ownSubmissionsOfTypeQuery } from "@/lib/tasks/studentQueries";
import { dbAs, setupSeededRulesEnv, UID } from "./fixtures";

const env = setupSeededRulesEnv();

/** The rules-testing context returns a compat-typed Firestore; the modular API accepts it at runtime. */
const studentDb = (uid: string) => dbAs(env(), uid) as unknown as Firestore;

describe("progress on a repeated task type (T53)", () => {
  it("a student lists their own attempts of one type, never another student's", async () => {
    await assertSucceeds(getDocs(ownSubmissionsOfTypeQuery(studentDb(UID.alice), UID.alice, "resume")));
    await assertFails(getDocs(ownSubmissionsOfTypeQuery(studentDb(UID.alice), UID.bob, "resume")));
  });
});
