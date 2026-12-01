import type { Client } from "@notionhq/client";
import { describe, expect, it, vi } from "vitest";
import { findOrCreateMainPage, MAIN_PAGE_TITLE } from "@/lib/notion/sync/scaffold";

vi.mock("@/lib/notion/client", () => ({
  notionRetry: <T>(fn: () => Promise<T>) => fn(),
}));

function setup() {
  const page = {
    object: "page",
    id: "main-page",
    url: "https://notion.so/main-page",
    in_trash: false,
    icon: null,
    properties: { title: { type: "title", title: [{ plain_text: MAIN_PAGE_TITLE }] } },
  };
  const notion = {
    pages: {
      retrieve: vi.fn().mockResolvedValue(page),
      create: vi.fn().mockResolvedValue(page),
      update: vi.fn().mockResolvedValue(page),
    },
    search: vi.fn().mockResolvedValue({ results: [] }),
    fileUploads: {
      create: vi.fn().mockResolvedValue({ id: "logo-upload" }),
      send: vi.fn().mockResolvedValue({ status: "uploaded" }),
    },
  };
  return { notion, page, client: notion as unknown as Client };
}

const icon = { type: "file_upload", file_upload: { id: "logo-upload" } };

describe("main page icon", () => {
  it("uploads the project PNG and attaches it when creating the page", async () => {
    const { notion, client } = setup();
    await findOrCreateMainPage(client);
    const file = notion.fileUploads.send.mock.calls[0][0].file;
    expect(file.data.type).toBe("image/png");
    const bytes = new Uint8Array(await file.data.arrayBuffer());
    expect([...bytes.slice(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    expect(notion.pages.create).toHaveBeenCalledWith(expect.objectContaining({ icon }));
  });

  it.each(["stored", "searched"])("adds the icon to an existing %s page without creating another", async (source) => {
    const { notion, page, client } = setup();
    notion.search.mockResolvedValue({ results: [page] });
    await expect(findOrCreateMainPage(client, source === "stored" ? page.id : undefined))
      .resolves.toEqual({ id: page.id, url: page.url });
    expect(notion.pages.update).toHaveBeenCalledWith({ page_id: page.id, icon });
    expect(notion.pages.create).not.toHaveBeenCalled();
  });

  it("preserves an existing icon without uploading it again", async () => {
    const { notion, page, client } = setup();
    notion.pages.retrieve.mockResolvedValue({ ...page, icon: { type: "file", file: { url: "https://notion.so/icon" } } });
    await findOrCreateMainPage(client, page.id);
    expect(notion.fileUploads.create).not.toHaveBeenCalled();
    expect(notion.pages.update).not.toHaveBeenCalled();
  });

  it("reuses the upload when the page must be created under a shared parent", async () => {
    const { notion, page, client } = setup();
    notion.pages.create.mockRejectedValueOnce(new Error("Workspace parent forbidden"));
    notion.search.mockResolvedValueOnce({ results: [] }).mockResolvedValueOnce({ results: [page] });
    await findOrCreateMainPage(client);
    expect(notion.pages.create).toHaveBeenLastCalledWith(expect.objectContaining({
      parent: { type: "page_id", page_id: page.id },
      icon,
    }));
    expect(notion.fileUploads.create).toHaveBeenCalledTimes(1);
  });

  it("reports an incomplete upload instead of creating an iconless page", async () => {
    const { notion, client } = setup();
    notion.fileUploads.send.mockResolvedValue({ status: "failed" });
    await expect(findOrCreateMainPage(client)).rejects.toThrow("failed");
    expect(notion.pages.create).not.toHaveBeenCalled();
  });

  it("propagates icon update failures without creating a duplicate page", async () => {
    const { notion, page, client } = setup();
    notion.pages.update.mockRejectedValue(new Error("Icon update forbidden"));
    await expect(findOrCreateMainPage(client, page.id)).rejects.toThrow("Icon update forbidden");
    expect(notion.search).not.toHaveBeenCalled();
    expect(notion.pages.create).not.toHaveBeenCalled();
  });
});
