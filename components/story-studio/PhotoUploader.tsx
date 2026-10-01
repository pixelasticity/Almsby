"use client";

import React, { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import Button from "@/components/ui/Button";
import Modal from "@/components/ui/Modal";
import { uploadStoryPhotoAction } from "@/app/(dashboard)/products/[id]/studio/actions";
import {
  compressPhotoIfNeeded,
  isAcceptableSource,
} from "@/lib/story/clientCompress";
import {
  ALLOWED_PHOTO_TYPES,
  MAX_STORY_PHOTOS,
} from "@/lib/story/photoTypes";
import {
  MAX_PHOTO_CAPTION_LENGTH,
  PHOTO_ROLES,
  photoAltText,
  type PhotoRole,
  type StoryPhoto,
} from "@/lib/story/photos";
import styles from "./story-studio.module.css";

/**
 * Drag-and-drop photo uploader for the story page.
 *
 * UPLOAD-ON-SELECT, PERSIST-ON-SAVE (deliberate): each photo is compressed in
 * the browser and written to R2 as soon as it is chosen, so the maker sees the
 * real stored image immediately — but the URL lands in StoryPage.photos on the
 * next Save/Publish, exactly like headline and body text. Nothing about the
 * page changes for a shopper until the maker saves, and the studio's existing
 * unsaved-changes indicator is what tells them so (this component adds a
 * photo-specific note for the same reason).
 *
 * Validation is duplicated ON PURPOSE: this component gives instant, specific
 * feedback (which file, which rule), and the server re-checks everything
 * (type/size in lib/story/storage.ts, URL origin in lib/story/photos.ts).
 * Client-side checks are UX, never the trust boundary.
 */
/**
 * One photo's editable fields. Empty values are dropped rather than stored as
 * "": "no role chosen" and "role: ''" must not be two states in the database.
 *
 * NOTE: the caption is NOT trimmed here. Trimming on every keystroke eats the
 * space in "hand stitched" while it is being typed; the server trims once, on
 * save (validateStoryPhotos), and that stored value is what shoppers see.
 */
function cleanPhoto(photo: StoryPhoto): StoryPhoto {
  const next: StoryPhoto = { url: photo.url };
  if (photo.role) next.role = photo.role;
  if (photo.caption) next.caption = photo.caption;
  return next;
}

type PhotoUploaderProps = {
  productId: string;
  /** Current (possibly unsaved) photos held by StoryStudio. */
  photos: StoryPhoto[];
  /** Last persisted photos — drives the "not saved yet" note. */
  savedPhotos: StoryPhoto[];
  /**
   * Receives an updater rather than a finished array: uploads resolve
   * asynchronously, so the append must apply to the LATEST list (a removal made
   * while an upload is in flight must not be undone by a late append). StoryStudio
   * passes its setState directly.
   */
  onChange: (updater: (previous: StoryPhoto[]) => StoryPhoto[]) => void;
};

type PendingUpload = { id: number; name: string };
type UploadFailure = { id: number; message: string };

export default function PhotoUploader({
  productId,
  photos,
  savedPhotos,
  onChange,
}: PhotoUploaderProps) {
  const tStudio = useTranslations("storyStudio");
  // Role labels are PUBLIC story copy (they appear on the story page), so they
  // live in the `story` namespace and are reused here rather than duplicated.
  const t = useTranslations("story");
  const inputRef = useRef<HTMLInputElement>(null);
  const nextId = useRef(0);

  const [isDragOver, setIsDragOver] = useState(false);
  const [pending, setPending] = useState<PendingUpload[]>([]);
  const [failures, setFailures] = useState<UploadFailure[]>([]);
  /**
   * The photos the "describe" panel is asking about: a batch that just uploaded,
   * or the single photo whose "Edit details" was pressed. Empty = panel closed.
   * Role/caption are NOT asked under every thumbnail — see the panel's comment.
   */
  const [detailUrls, setDetailUrls] = useState<string[]>([]);
  const firstDetailRef = useRef<HTMLSelectElement>(null);

  /**
   * Derived, never stored: a photo removed from the grid must leave the panel
   * with it, and a stale URL here must not keep the panel open on its own.
   */
  const detailPhotos = photos.filter((photo) => detailUrls.includes(photo.url));
  const detailsOpen = detailPhotos.length > 0;
  // A batch with nothing filled in yet is a step you can skip; once the maker
  // has said something, the same exit is an acknowledgement. One button, and a
  // label that matches what pressing it means right now.
  const batchDescribed = detailPhotos.some((photo) =>
    Boolean(photo.role || photo.caption)
  );

  const photosChanged =
    photos.length !== savedPhotos.length ||
    photos.some(
      (photo, index) =>
        photo.url !== savedPhotos[index]?.url ||
        photo.role !== savedPhotos[index]?.role ||
        photo.caption !== savedPhotos[index]?.caption
    );

  function roleLabelFor(photo: StoryPhoto): string | undefined {
    return photo.role ? t(`photoRoles.${photo.role}`) : undefined;
  }

  /** Patch one photo's role/caption in place. */
  function updatePhoto(url: string, patch: { role?: PhotoRole; caption?: string }) {
    onChange((previous) =>
      previous.map((photo) =>
        photo.url === url ? cleanPhoto({ ...photo, ...patch }) : photo
      )
    );
  }

  /** Remove a photo everywhere it appears: the grid and the describe panel. */
  function removePhoto(url: string) {
    onChange((previous) => previous.filter((item) => item.url !== url));
    setDetailUrls((previous) => previous.filter((item) => item !== url));
  }

  /**
   * "Make cover" = move to the front. Position is the cover (see PhotoGallery),
   * so there is no separate flag to keep in sync.
   */
  function makeCover(url: string) {
    onChange((previous) => {
      const cover = previous.find((photo) => photo.url === url);
      if (!cover) return previous;
      return [cover, ...previous.filter((photo) => photo.url !== url)];
    });
  }

  async function handleFiles(list: FileList | null) {
    const selected = Array.from(list ?? []);
    if (selected.length === 0) return;

    // Room is computed once, up front, against the cap the server also enforces.
    const room = Math.max(0, MAX_STORY_PHOTOS - photos.length - pending.length);
    const accepted: File[] = [];
    const rejected: UploadFailure[] = [];

    for (const file of selected) {
      if (!isAcceptableSource(file)) {
        rejected.push({
          id: nextId.current++,
          message: ALLOWED_PHOTO_TYPES.has(file.type)
            ? tStudio("photosTooLarge", { name: file.name })
            : tStudio("photosUnsupported", { name: file.name }),
        });
        continue;
      }
      if (accepted.length >= room) {
        rejected.push({
          id: nextId.current++,
          message: tStudio("photosMaxReached", { max: MAX_STORY_PHOTOS }),
        });
        continue;
      }
      accepted.push(file);
    }

    setFailures(rejected);
    if (accepted.length === 0) return;

    const entries = accepted.map((file) => ({
      id: nextId.current++,
      name: file.name,
    }));
    setPending((prev) => [...prev, ...entries]);

    // Sequential on purpose: one decode + one upload at a time keeps memory
    // sane on a phone and avoids a burst of concurrent writes to R2.
    const added: string[] = [];
    for (let index = 0; index < accepted.length; index += 1) {
      const file = accepted[index];
      const entry = entries[index];
      try {
        const { file: upload } = await compressPhotoIfNeeded(file);
        const body = new FormData();
        body.append("file", upload);
        const result = await uploadStoryPhotoAction(productId, body);
        if (result.ok) {
          // The upload supplies a URL and nothing else. What the photo SHOWS and
          // what it says are the maker's call, asked in the describe panel the
          // moment the batch lands — and skippable, like everything here.
          added.push(result.url);
          onChange((previous) => [...previous, { url: result.url }]);
        } else {
          setFailures((prev) => [
            ...prev,
            { id: entry.id, message: result.error },
          ]);
        }
      } catch (error) {
        // Transport-level failure (offline, expired session). Never silent:
        // the original error is logged and the maker is told which file failed.
        console.error(
          `PhotoUploader: upload of ${file.name} failed (product ${productId})`,
          error
        );
        setFailures((prev) => [
          ...prev,
          {
            id: entry.id,
            message: tStudio("photosUploadFailed", { name: file.name }),
          },
        ]);
      } finally {
        setPending((prev) => prev.filter((item) => item.id !== entry.id));
      }
    }

    // Open the describe step for what actually uploaded — a photo that failed
    // has its error listed instead, and nothing is asked about it.
    if (added.length > 0) {
      setDetailUrls((previous) => [
        ...previous,
        ...added.filter((url) => !previous.includes(url)),
      ]);
    }
  }

  return (
    <section className={styles.photosSection} aria-labelledby="story-photos-heading">
      <div className={styles.photosHeader}>
        <h2 className={styles.sectionTitle} id="story-photos-heading">
          {tStudio("photosHeading")}
        </h2>
        {/* Upload progress / count — only once there is something to count. */}
        {pending.length > 0 || photos.length > 0 ? (
          <span className={styles.photosCount} role="status" aria-live="polite">
            {pending.length > 0
              ? tStudio("photosUploadingCount", { count: pending.length })
              : tStudio("photosCount", { count: photos.length })}
          </span>
        ) : null}
      </div>
      <p className={styles.photosHelper} id="story-photos-hint">
        {tStudio("photosHelper")}
      </p>

      {/* The dropzone. The input stays out of the tab order (the button is the
          labelled control), so keyboard users get one clean stop. */}
      <div
        className={`${styles.dropzone} ${isDragOver ? styles.dropzoneActive : ""}`}
        onDragOver={(event) => {
          event.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setIsDragOver(false);
          void handleFiles(event.dataTransfer?.files ?? null);
        }}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={Array.from(ALLOWED_PHOTO_TYPES).join(",")}
          className={styles.fileInput}
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            void handleFiles(event.target.files);
            // Reset so choosing the same file twice still fires onChange.
            event.target.value = "";
          }}
        />
        <button
          type="button"
          className={styles.dropzoneButton}
          onClick={() => inputRef.current?.click()}
          aria-describedby="story-photos-hint"
        >
          <span className={styles.dropzoneIcon} aria-hidden="true">
            <svg width="28" height="28" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="1.5"
                d="M12 16V4m0 0L8 8m4-4l4 4M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2"
              />
            </svg>
          </span>
          <span className={styles.dropzoneTitle}>{tStudio("photosDropPrompt")}</span>
          <span className={styles.dropzoneBrowse}>{tStudio("photosBrowse")}</span>
        </button>
        <p className={styles.dropzoneHint}>{tStudio("photosTypes")}</p>
      </div>

      {/* Failures are listed, never swallowed (AGENTS rule 1). */}
      {failures.length > 0 ? (
        <ul className={styles.photosErrors} role="alert">
          {failures.map((failure) => (
            <li key={failure.id}>{failure.message}</li>
          ))}
        </ul>
      ) : null}

      {/* The describe step: role and caption asked ONCE, in a modal, right after
          a batch uploads (or from a tile's "Edit details" for a photo that is
          already there). Values write straight into the unsaved draft, so every
          way out of the modal — ✕, Escape, backdrop, the button — means the same
          thing: close. The studio's Save is still what persists. */}
      <Modal
        open={detailsOpen}
        onClose={() => setDetailUrls([])}
        title={tStudio("photosDetailsTitle")}
        closeLabel={tStudio("photosDetailsClose")}
        initialFocusRef={firstDetailRef}
      >
        <p className={styles.detailsHint}>{tStudio("photosDetailsHint")}</p>
        <ul className={styles.detailsList}>
          {detailPhotos.map((photo, index) => (
            <li key={photo.url} className={styles.detailsItem}>
              <img
                src={photo.url}
                alt={photoAltText(
                  photo,
                  roleLabelFor(photo),
                  tStudio("photosTileAlt", {
                    number: photos.indexOf(photo) + 1,
                  })
                )}
                className={styles.detailsThumb}
              />
              <div className={styles.detailsFields}>
                {/* What the photo SHOWS. Optional by design — a photo with no
                    role renders without a badge rather than a guessed one. */}
                <label className={styles.uploadField}>
                  <span className={styles.uploadFieldLabel}>
                    {tStudio("photosRoleLabel")}
                  </span>
                  <select
                    ref={index === 0 ? firstDetailRef : null}
                    className={styles.uploadSelect}
                    value={photo.role ?? ""}
                    onChange={(event) =>
                      updatePhoto(photo.url, {
                        role: (event.target.value || undefined) as
                          | PhotoRole
                          | undefined,
                      })
                    }
                  >
                    <option value="">{tStudio("photosRolePrompt")}</option>
                    {PHOTO_ROLES.map((role) => (
                      <option key={role} value={role}>
                        {t(`photoRoles.${role}`)}
                      </option>
                    ))}
                  </select>
                </label>

                <label className={styles.uploadField}>
                  <span className={styles.uploadFieldLabel}>
                    {tStudio("photosCaptionLabel")}
                  </span>
                  <input
                    type="text"
                    className={styles.uploadCaption}
                    value={photo.caption ?? ""}
                    maxLength={MAX_PHOTO_CAPTION_LENGTH}
                    placeholder={tStudio("photosCaptionPlaceholder")}
                    onChange={(event) =>
                      updatePhoto(photo.url, { caption: event.target.value })
                    }
                  />
                </label>
              </div>
            </li>
          ))}
        </ul>
        <div className={styles.detailsActions}>
          <Button
            variant={batchDescribed ? "primary" : "secondary"}
            className={styles.detailsDismiss}
            onClick={() => setDetailUrls([])}
          >
            {batchDescribed
              ? tStudio("photosDetailsDone")
              : tStudio("photosDetailsSkip")}
          </Button>
        </div>
      </Modal>

      {photos.length > 0 || pending.length > 0 ? (
        <ul className={styles.uploadGrid}>
          {photos.map((photo, index) => {
            // One label per photo, used by both the alt text and the badge —
            // and it comes from the same `story.photoRoles.*` copy the public
            // gallery renders, so the maker sees what the shopper will see.
            const roleLabel = roleLabelFor(photo);
            return (
              <li key={photo.url} className={styles.uploadCard}>
                <div className={styles.uploadTile}>
                  <img
                    src={photo.url}
                    alt={photoAltText(
                      photo,
                      roleLabel,
                      tStudio("photosTileAlt", { number: index + 1 })
                    )}
                    className={styles.uploadTileImg}
                  />
                  {/* What the photo SHOWS, straight from the role dropdown. A
                      photo with no role shows NO badge rather than a guessed
                      one — exactly how PhotoGallery renders the public page.

                      This replaced a static "Cover" pill: cover is POSITION
                      (the first photo leads the story), and it is shown by the
                      hero treatment in the preview and on the public page. The
                      uploader grid deliberately carries no second "this one
                      leads" marker, so the badge has one meaning, not two. */}
                  {roleLabel ? (
                    <span className={styles.uploadRoleBadge}>{roleLabel}</span>
                  ) : null}
                  <Button
                    variant="ghost"
                    className={styles.uploadRemove}
                    onClick={() => removePhoto(photo.url)}
                    aria-label={`${tStudio("photosRemove")} ${index + 1}`}
                    title={tStudio("photosRemove")}
                  >
                    ×
                  </Button>
                </div>

                {/* Actions only. Role/caption are asked in the describe modal
                    above, so a tile stays a thumbnail — not a two-field form
                    repeated for every photo in the grid. */}
                <div className={styles.uploadActions}>
                  <Button
                    variant="ghost"
                    className={styles.uploadEdit}
                    onClick={() => setDetailUrls([photo.url])}
                    aria-label={`${tStudio("photosEditDetails")} ${index + 1}`}
                    title={tStudio("photosEditDetails")}
                  >
                    {tStudio("photosEditDetails")}
                  </Button>

                  {index > 0 ? (
                    <Button
                      variant="ghost"
                      className={styles.uploadCoverButton}
                      onClick={() => makeCover(photo.url)}
                    >
                      {tStudio("photosSetCover")}
                    </Button>
                  ) : null}
                </div>
              </li>
            );
          })}
          {pending.map((item) => (
            <li key={item.id} className={styles.uploadCard}>
              <div className={`${styles.uploadTile} ${styles.uploadTilePending}`}>
                <span className={styles.uploadSpinner} aria-hidden="true" />
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      {photosChanged ? (
        <p className={styles.photosNote}>{tStudio("photosUnsaved")}</p>
      ) : null}
    </section>
  );
}
