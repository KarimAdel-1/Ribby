import { useState } from "react";
import { Button, ErrorNotice, Loading, Panel, PanelHeader, Placeholder, Tag } from "../kit";
import { call, useAction, useCall } from "../lib/api";
import { KeyPoints, QuestionForm } from "../screens/IssuePanel";
import { PageIntro } from "./layout";
import type { BankQuestion } from "../../../src/shared/types";

/**
 * The team's question bank: questions you ask often, each with what a good answer includes. Add
 * one to any candidate's plan; after the interview Ribby shows which key points came up.
 */
export function QuestionBank() {
  const bank = useCall<BankQuestion[]>("questionBank", {});
  const [items, setItems] = useState<BankQuestion[]>();
  const [editing, setEditing] = useState<string>();
  const remove = useAction();
  const list = items ?? bank.data ?? [];
  const save = async (
    v: { question: string; keyPoints: string[]; competency: string },
    id?: string,
  ) => {
    setItems(await call<BankQuestion[]>("saveBankQuestion", { ...v, id }));
    setEditing(undefined);
  };
  return (
    <div className="mx-auto grid max-w-[1180px] grid-cols-[minmax(0,1fr)] gap-4">
      <PageIntro
        title="Question bank"
        subtitle="Questions your team asks often, with what a good answer includes"
      />
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <Panel className="grid gap-4 p-5 sm:p-6">
          <PanelHeader
            title="Your questions"
            subtitle={`${list.length} question${list.length === 1 ? "" : "s"} · add any of them to a candidate's plan`}
          />
          {bank.loading && !bank.data ? (
            <Loading label="Loading the question bank…" />
          ) : bank.error ? (
            <ErrorNotice error={bank.error} />
          ) : list.length === 0 ? (
            <Placeholder>No questions yet. Add the first one on the right.</Placeholder>
          ) : (
            <ul className="m-0 grid list-none gap-3 p-0">
              {list.map((q) => (
                <li key={q.id} className="rounded-2xl border border-line/70 bg-white p-4">
                  {editing === q.id ? (
                    <QuestionForm
                      idPrefix={`bank-${q.id}`}
                      initial={q}
                      showCompetency
                      submitLabel="Save question"
                      busyLabel="Saving…"
                      onCancel={() => setEditing(undefined)}
                      onSubmit={(v) => save(v, q.id)}
                    />
                  ) : (
                    <div className="grid gap-2.5">
                      <p className="m-0 text-[14px] leading-snug">{q.question}</p>
                      {q.competency && (
                        <div className="flex flex-wrap gap-1.5">
                          <Tag>{q.competency}</Tag>
                        </div>
                      )}
                      <KeyPoints points={q.keyPoints} />
                      <div className="flex gap-2">
                        <Button small variant="ghost" onClick={() => setEditing(q.id)}>
                          Edit
                        </Button>
                        <Button
                          small
                          variant="ghost"
                          disabled={remove.busy}
                          onClick={() =>
                            remove.run(async () =>
                              setItems(
                                await call<BankQuestion[]>("deleteBankQuestion", { id: q.id }),
                              ),
                            )
                          }
                        >
                          Remove
                        </Button>
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          {remove.error && <ErrorNotice error={remove.error} />}
        </Panel>
        <Panel className="grid gap-4 p-5 sm:p-6">
          <PanelHeader title="Add a question" subtitle="Kept in Ribby for the whole team" />
          <QuestionForm
            idPrefix="bank-new"
            showCompetency
            submitLabel="Add to the bank"
            busyLabel="Adding…"
            onSubmit={(v) => save(v)}
          />
        </Panel>
      </div>
    </div>
  );
}
