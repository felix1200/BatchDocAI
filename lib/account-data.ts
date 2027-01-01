import { createAdminClient } from "@/lib/supabase/admin";

type AdminClient = ReturnType<typeof createAdminClient>;

const STORAGE_BUCKET = "private-documents";
const LIST_PAGE_SIZE = 1000;
const REMOVE_CHUNK_SIZE = 100;

export type DeletionResult =
  | { ok: true; deletedJobCount: number }
  | { ok: false; status: number; error: string };

async function listFilesRecursively(admin: AdminClient, prefix: string): Promise<{ paths: string[]; error?: string }> {
  const storage = admin.storage.from(STORAGE_BUCKET);
  const paths: string[] = [];
  let offset = 0;

  while (true) {
    const { data, error } = await storage.list(prefix, { limit: LIST_PAGE_SIZE, offset });
    if (error) return { paths: [], error: error.message };
    const entries = data || [];
    if (!entries.length) break;

    for (const entry of entries) {
      const entryPath = `${prefix}/${entry.name}`;
      if (entry.id) {
        paths.push(entryPath);
      } else {
        const nested = await listFilesRecursively(admin, entryPath);
        if (nested.error) return { paths: [], error: nested.error };
        paths.push(...nested.paths);
      }
    }

    if (entries.length < LIST_PAGE_SIZE) break;
    offset += LIST_PAGE_SIZE;
  }

  return { paths };
}

async function deleteUserStorage(admin: AdminClient, userId: string): Promise<{ error?: string }> {
  const storage = admin.storage.from(STORAGE_BUCKET);
  const prefixes = [userId, `ocr-tmp/${userId}`];
  const allPaths = new Set<string>();

  for (const prefix of prefixes) {
    const listed = await listFilesRecursively(admin, prefix);
    if (listed.error) return { error: listed.error };
    for (const path of listed.paths) allPaths.add(path);
  }

  const paths = [...allPaths];
  for (let index = 0; index < paths.length; index += REMOVE_CHUNK_SIZE) {
    const chunk = paths.slice(index, index + REMOVE_CHUNK_SIZE);
    const { error } = await storage.remove(chunk);
    if (error) return { error: error.message };
  }
  return {};
}

async function releaseDocumentJobLocks(admin: AdminClient, userId: string, jobIds: string[]) {
  for (const jobId of jobIds) {
    await admin.rpc("release_document_job_deletion_lock", {
      p_job_id: jobId,
      p_user_id: userId,
    });
  }
}

function describeLockFailure(lockResult: string) {
  switch (lockResult) {
    case "processing":
      return "A batch is still processing. Wait for processing to finish, then try again.";
    case "ocr_active":
      return "OCR is still processing a page. Wait for it to finish, then try again.";
    case "finalization_active":
      return "An upload is still being finalized. Wait a moment, then try again.";
    case "already_deleting":
      return "Another deletion is already in progress. Wait a moment, then try again.";
    default:
      return "A batch could not be locked for deletion. Wait a moment, then try again.";
  }
}

async function lockUserJobs(admin: AdminClient, userId: string): Promise<{ ok: true; jobIds: string[] } | { ok: false; status: number; error: string }> {
  const { data: jobs, error } = await admin
    .from("document_jobs")
    .select("id")
    .eq("user_id", userId)
    .order("created_at", { ascending: true });
  if (error) return { ok: false, status: 500, error: "Could not load your batches. Please try again." };

  const lockedJobIds: string[] = [];
  for (const job of jobs || []) {
    const { data: lockResult, error: lockError } = await admin.rpc("acquire_document_job_deletion_lock", {
      p_job_id: job.id,
      p_user_id: userId,
      p_uploaded_only: false,
    });
    if (lockError) {
      await releaseDocumentJobLocks(admin, userId, lockedJobIds);
      return { ok: false, status: 500, error: "Could not safely lock your batches for deletion. Please try again." };
    }
    if (lockResult === "not_found") continue;
    if (lockResult !== "acquired") {
      await releaseDocumentJobLocks(admin, userId, lockedJobIds);
      return { ok: false, status: 409, error: describeLockFailure(String(lockResult)) };
    }
    lockedJobIds.push(job.id);
  }

  return { ok: true, jobIds: lockedJobIds };
}

export async function deleteAllUserDocuments(admin: AdminClient, userId: string): Promise<DeletionResult> {
  const lock = await lockUserJobs(admin, userId);
  if (!lock.ok) return lock;

  let completed = false;
  try {
    const storageCleanup = await deleteUserStorage(admin, userId);
    if (storageCleanup.error) {
      return { ok: false, status: 500, error: "Could not remove private files from storage. Your records were not deleted; please try again." };
    }

    const { data: deleted, error: deleteError } = await admin
      .from("document_jobs")
      .delete()
      .eq("user_id", userId)
      .select("id");
    if (deleteError) {
      return { ok: false, status: 500, error: "Could not delete your document records. Please try again." };
    }

    completed = true;

    // Best-effort sweep for objects uploaded while deletion was running.
    const finalCleanup = await deleteUserStorage(admin, userId);
    if (finalCleanup.error) {
      console.error("Final storage cleanup after document deletion failed", { userId, message: finalCleanup.error });
      return { ok: false, status: 500, error: "Document records were deleted, but some private files could not be removed. Run deletion again to finish cleanup." };
    }

    return { ok: true, deletedJobCount: deleted?.length ?? lock.jobIds.length };
  } finally {
    if (!completed) await releaseDocumentJobLocks(admin, userId, lock.jobIds);
  }
}

export async function deleteUserAccountAndData(admin: AdminClient, userId: string): Promise<DeletionResult> {
  const lock = await lockUserJobs(admin, userId);
  if (!lock.ok) return lock;

  let completed = false;
  try {
    const storageCleanup = await deleteUserStorage(admin, userId);
    if (storageCleanup.error) {
      return { ok: false, status: 500, error: "Could not remove private files from storage. Your account was not deleted; please try again." };
    }

    const { error: deleteUserError } = await admin.auth.admin.deleteUser(userId);
    if (deleteUserError) {
      console.error("Account deletion failed", { userId, message: deleteUserError.message });
      return { ok: false, status: 500, error: "Could not delete your account. Please try again or contact support." };
    }

    completed = true;

    // Best-effort sweep for objects uploaded immediately before the account was removed.
    const finalCleanup = await deleteUserStorage(admin, userId);
    if (finalCleanup.error) {
      console.error("Final storage cleanup after account deletion failed", { userId, message: finalCleanup.error });
    }

    return { ok: true, deletedJobCount: lock.jobIds.length };
  } finally {
    if (!completed) await releaseDocumentJobLocks(admin, userId, lock.jobIds);
  }
}
