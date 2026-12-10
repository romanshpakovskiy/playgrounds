"use client";

import {
  EQUIPMENT_VALUES,
  formatMessage,
  isWithinPilotCity,
  messages,
  PROPOSAL_RULES,
  SITE_LIMITS,
  type Coordinate,
  type Equipment,
  type ProposalField,
  type ProposalFieldReason,
  type SiteSummary,
} from "@playgrounds/shared";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
  type RefObject,
} from "react";

import { editSite as patchSite, removeSite, sendSite } from "@/app/lib/admin/sites";
import { fetchAddress } from "@/app/lib/geocode";
import { osmObjectUrl } from "@/app/lib/siteLinks";
import {
  findNearbyDuplicate,
  photoIssue,
  sendProposal,
  type NearbyDuplicate,
} from "@/app/lib/proposals";
import { MapPinIcon, PhotoIcon } from "./icons";
import styles from "./MapView.module.css";

/** Сообщение над кнопкой отправки, когда сервер отказал. */
type FormError = "invalid" | "limit" | "unavailable";

type FieldIssue = { field: ProposalField; reason: ProposalFieldReason };

/**
 * Режим формы (спецификация 0004: одна форма на три режима): гость предлагает
 * площадку на проверку, администратор добавляет её сразу или правит существующую.
 * Тексты и адрес отправки зависят от режима, поля — одни и те же.
 */
export type ProposalFormMode = "guest" | "adminAdd" | "adminEdit";

type ProposalFormProps = {
  /** Режим по умолчанию — гостевой: страница «/» своего поведения не меняет (ADR 0010 §3). */
  mode?: ProposalFormMode;
  /** Режим adminEdit: площадка до правки — префилл всех полей и цель PATCH/DELETE. */
  editSite?: SiteSummary | undefined;
  /** Идёт выбор точки: окно закрыто, пока посетитель кликает по карте. */
  isPicking: boolean;
  /** Выбранная на карте точка; в режиме правки — перенесённая или текущая. */
  point: Coordinate | null;
  /** Скрыть окно и выбрать точку кликом по карте. */
  onPickPoint: () => void;
  /** Заявка или правка принята: окно закрывается, результат объявляет сообщение на карте. */
  onSubmitted: () => void;
  /** Режим adminEdit: площадка удалена — окно закрывается, карта обновится. */
  onDeleted?: (() => void) | undefined;
  onClose: () => void;
  /** Элемент, к которому фокус возвращается, когда окно закрывается. */
  returnFocusTo: RefObject<HTMLElement | null>;
};

const reasonText = (reason: ProposalFieldReason): string =>
  messages[`form.error.${reason}` as keyof typeof messages];
const formErrorText = (kind: FormError): string =>
  messages[`form.error.${kind}` as keyof typeof messages];
const equipmentLabel = (value: Equipment): string =>
  messages[`map.filter.${value}` as keyof typeof messages];

/** Enter в текстовом поле не отправляет заявку: для этого есть кнопка отправки. */
const keepEnterInField = (event: KeyboardEvent<HTMLInputElement>) => {
  if (event.key === "Enter") {
    event.preventDefault();
  }
};

/**
 * Форма площадки (прототип): название, описание, фото, адрес, точка на карте
 * и снаряды. Нативный `<dialog>` держит фокус внутри и закрывается клавишей Esc. Пока
 * точку выбирают, окно закрыто, а состояние формы живёт — заполненное не теряется.
 * Гостевый режим отправляет заявку на проверку, админские публикуют сразу
 * (ADR 0010/0011: добавление и правка — режимы одной формы).
 */
export function ProposalForm({
  mode = "guest",
  editSite,
  isPicking,
  point,
  onPickPoint,
  onSubmitted,
  onDeleted,
  onClose,
  returnFocusTo,
}: ProposalFormProps) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const pointRef = useRef<HTMLButtonElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  /** Точку уже выбирали: вернувшись с карты, фокус встаёт на кнопку точки, а не на название. */
  const pickedBeforeRef = useRef(false);
  const deleteButtonRef = useRef<HTMLButtonElement>(null);
  const deleteCancelRef = useRef<HTMLButtonElement>(null);

  // Режим правки: площадка до изменений — префилл и цель PATCH/DELETE.
  const editing = mode === "adminEdit" ? (editSite ?? null) : null;
  const isAdminAdd = mode === "adminAdd";
  const isAdminEdit = editing !== null;

  const [name, setName] = useState(editing?.name ?? "");
  const [description, setDescription] = useState(editing?.description ?? "");
  /**
   * null — адрес не вводили; тогда в поле подставляется текст по выбранной точке.
   * В режиме правки поле инициализировано значением площадки (пусть пустым):
   * нетронутое поле не подставляет «Точку на карте» и не пишет мусор (ADR 0011 §4).
   * Гостю и добавлению оставлен null — подстановка адреса по точке их и украшает.
   */
  const [address, setAddress] = useState<string | null>(editing ? (editing.address ?? "") : null);
  const [photo, setPhoto] = useState<File | null>(null);
  /** Режим правки: администратор попросил убрать текущее фото площадки. */
  const [isPhotoRemoved, setIsPhotoRemoved] = useState(false);
  const [equipment, setEquipment] = useState<Equipment[]>(editing?.equipment ?? []);
  const [isSending, setIsSending] = useState(false);
  const [fieldIssues, setFieldIssues] = useState<FieldIssue[]>([]);
  const [formError, setFormError] = useState<FormError | null>(null);
  /** Значение скрытой ловушки: человек его не видит, скрипт заполняет всё подряд (ADR 0008). */
  const [website, setWebsite] = useState("");
  /** Ответ поиска дубля для конкретной точки; сменили точку — ответ больше не про неё. */
  const [duplicateForPoint, setDuplicateForPoint] = useState<{
    point: Coordinate;
    duplicate: NearbyDuplicate;
  } | null>(null);
  /** Время от открытия формы: быстрее трёх секунд заполняет скрипт, а не человек. */
  const openedAtRef = useRef<number | null>(null);
  /** Подтверждение удаления: вместо «Удалить» — вопрос и кнопки «Отмена»/«Удалить». */
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  // Режим меняет только тексты и адрес отправки; поля и поведение окна — одни и те же.
  const titleText =
    mode === "adminAdd"
      ? messages["admin.sites.formTitle"]
      : mode === "adminEdit"
        ? messages["admin.sites.editTitle"]
        : messages["form.title"];
  const hintText =
    mode === "adminAdd"
      ? messages["admin.sites.formHint"]
      : mode === "adminEdit"
        ? messages["admin.sites.editHint"]
        : messages["form.hint"];
  const submitText =
    mode === "adminAdd"
      ? messages["admin.sites.formSubmit"]
      : mode === "adminEdit"
        ? messages["admin.sites.save"]
        : messages["form.submit"];

  const titleId = useId();
  const fieldId = useId();
  const nameId = `${fieldId}-name`;
  const addressId = `${fieldId}-address`;
  const photoLabelId = `${fieldId}-photo-label`;
  const pointLabelId = `${fieldId}-point-label`;
  const equipmentLabelId = `${fieldId}-equipment-label`;
  const errorId = (field: ProposalField) => `${fieldId}-${field}-error`;

  // Окно открыто, пока не идёт выбор точки: тогда карта должна принимать клики.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    if (isPicking) {
      dialog.close();
      return;
    }
    if (!dialog.open) {
      dialog.showModal();
    }
    // Часы формы стартуют при открытии окна, а не при рендере: Date.now в рендере нечиста.
    if (openedAtRef.current === null) {
      openedAtRef.current = Date.now();
    }
    if (pickedBeforeRef.current) {
      pointRef.current?.focus();
    } else {
      nameRef.current?.focus();
    }
  }, [isPicking]);

  // Форма размонтируется, когда её закрывают: окно освобождает страницу, фокус возвращается
  // к кнопке, открывшей форму (после выбора точки браузер помнил бы уже убранную «Отмена»).
  useEffect(() => {
    const dialog = dialogRef.current;
    const trigger = returnFocusTo.current;
    return () => {
      if (dialog?.open) {
        dialog.close();
      }
      trigger?.focus();
    };
  }, [returnFocusTo]);

  // Подтверждение удаления появляется — фокус сразу на «Отмена»: безопасное действие
  // под рукой, Enter по умолчанию ничего не ломает. «Отмена» возвращает фокус кнопке
  // «Удалить»: в эффекте, потому что она перемонтируется вместе с ответом setState.
  const wasConfirmingDeleteRef = useRef(false);
  useEffect(() => {
    if (isConfirmingDelete) {
      wasConfirmingDeleteRef.current = true;
      deleteCancelRef.current?.focus();
      return;
    }
    if (wasConfirmingDeleteRef.current) {
      wasConfirmingDeleteRef.current = false;
      deleteButtonRef.current?.focus();
    }
  }, [isConfirmingDelete]);

  const reasonOf = (field: ProposalField): ProposalFieldReason | undefined =>
    fieldIssues.find((issue) => issue.field === field)?.reason;
  const clearFieldIssue = (field: ProposalField) =>
    setFieldIssues((current) => current.filter((issue) => issue.field !== field));

  // После выбора точки — поиск возможного дубля тем же публичным запросом, что и карта
  // (ADR 0008). Ответ хранится вместе со своей точкой: сменили точку — подсказка скрыта,
  // устаревший ответ показать нельзя.
  useEffect(() => {
    if (point === null || !isWithinPilotCity(point)) {
      return;
    }
    void findNearbyDuplicate(point).then((found) => {
      if (found !== null) {
        setDuplicateForPoint({ point, duplicate: found });
      }
    });
  }, [point]);

  const duplicate =
    duplicateForPoint !== null && duplicateForPoint.point === point
      ? duplicateForPoint.duplicate
      : null;

  const hasName = name.trim().length > 0;
  const hasPoint = point !== null;
  // Точка вне города пилота: сервер такую заявку отклонит, отправка недоступна.
  const pointOutsideCity = point !== null && !isWithinPilotCity(point);
  const canSubmit = hasName && hasPoint && !pointOutsideCity && !isSending && !isDeleting;
  // Подсказка о правилах видна, когда отправка недоступна, а заполнение уже начато: есть только
  // название или только точка.
  const showRequiredHint = hasName !== hasPoint;
  const addressValue = address ?? (hasPoint ? messages["form.pointAsAddress"] : "");
  // Режим правки: точка перенесена с текущего места площадки (спецификация 0004 —
  // кнопка тогда читается «Точка выбрана · изменить», а до переноса — «Переместить…»).
  const pointMoved =
    editing !== null &&
    point !== null &&
    (point.lon !== editing.location.lon || point.lat !== editing.location.lat);

  /**
   * Автоопределение адреса — тем же поводом, что и подсказка о дубле: одна выбранная
   * точка, не движение мыши (ADR 0013 §3). Запрос уходит, только пока поле пусто и
   * нетронуто: гость и режим добавления, `address === null`; введённое вручную не
   * перезаписывается, в режиме правки адрес площадки уже заполнен. Прилёт читает
   * поле и точку по ref: печать или перепостановка точки во время полёта отменяет
   * автозаполнение — медленный ответ от прежней точки не подставит свою улицу.
   */
  const addressRef = useRef(address);
  const geocodePointRef = useRef(point);
  const [isLookingAddress, setIsLookingAddress] = useState(false);
  useEffect(() => {
    if (point === null || pointOutsideCity || editing !== null || address !== null) {
      return;
    }
    // Приглушённая строка включается в микрозадаче: эффект не рендерит каскадом.
    void Promise.resolve()
      .then(() => setIsLookingAddress(true))
      .then(() => fetchAddress(point))
      .then((found) => {
        setIsLookingAddress(false);
        if (
          found !== null &&
          addressRef.current === null &&
          geocodePointRef.current === point
        ) {
          setAddress(found);
        }
      });
  }, [point, address, editing, pointOutsideCity]);

  // Поле и точка живут своей жизнью: ref'ы всегда видят актуальные значения на прилёте.
  useEffect(() => {
    addressRef.current = address;
    geocodePointRef.current = point;
  }, [address, point]);
  // Приглушённая строка видна, только пока запрос летит и поле всё ещё нетронуто.
  const isAddressLooking = isLookingAddress && address === null && editing === null;

  const close = () => {
    // Пока отправка или удаление в полёте, окно не закрывают: иначе результат потеряется
    // (DELETE на сервере успеет пройти, а карта узнает об этом только при следующей догрузке).
    if (isSending || isDeleting) {
      return;
    }
    dialogRef.current?.close();
    onClose();
  };

  const handlePickPoint = () => {
    pickedBeforeRef.current = true;
    clearFieldIssue("location");
    onPickPoint();
  };

  const handlePhoto = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    // Явно неподходящий файл не отправляем: сервер отказал бы, а грузить его долго.
    const issue = await photoIssue(file);
    setFieldIssues(issue ? [{ field: "photo", reason: issue }] : []);
    setPhoto(issue ? null : file);
  };

  const removePhoto = () => {
    setPhoto(null);
    clearFieldIssue("photo");
    // Иначе тот же файл после «Убрать» не выберется: значение поля не изменилось бы.
    if (fileRef.current) {
      fileRef.current.value = "";
    }
  };

  /** Режим правки: «Убрать» у текущего фото — площадка останется без фото (ADR 0011 §1). */
  const removeCurrentPhoto = () => {
    setIsPhotoRemoved(true);
    clearFieldIssue("photo");
  };

  const toggleEquipment = (value: Equipment) => {
    setEquipment((current) =>
      current.includes(value) ? current.filter((item) => item !== value) : [...current, value],
    );
    clearFieldIssue("equipment");
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSubmit || !point) {
      return;
    }

    setIsSending(true);
    setFieldIssues([]);
    setFormError(null);
    const payload = {
      name,
      description,
      address: addressValue.trim() || null,
      location: point,
      equipment,
    };

    // Админ публикует площадку сразу: ни ловушки, ни времени заполнения (ADR 0010 §4).
    if (isAdminAdd) {
      const result = await sendSite(payload, photo);
      setIsSending(false);

      if (result.ok) {
        dialogRef.current?.close();
        onSubmitted();
        return;
      }
      if (result.kind === "unauthorized") {
        // Сессия истекла: серверная проверка cookie вернёт форму входа (как у очереди).
        router.refresh();
        return;
      }
      if (result.kind === "fields") {
        setFieldIssues(result.errors.map(({ field, reason }) => ({ field, reason })));
        setFormError("invalid");
        return;
      }
      setFormError("unavailable");
      return;
    }

    // Режим правки: все поля формы одним PATCH; замки за реальные изменения считает
    // updateSite, поэтому прислать всё сразу — безопасно (ADR 0011 §2).
    if (isAdminEdit && editing) {
      const photoChange = photo
        ? { action: "replace" as const, file: photo }
        : isPhotoRemoved
          ? { action: "remove" as const }
          : { action: "keep" as const };
      const result = await patchSite(editing.id, payload, photoChange);
      setIsSending(false);

      if (result.ok) {
        dialogRef.current?.close();
        onSubmitted();
        return;
      }
      if (result.kind === "unauthorized") {
        // Сессия истекла: серверная проверка cookie вернёт форму входа (как у очереди).
        router.refresh();
        return;
      }
      if (result.kind === "not_found") {
        // Площадка исчезла (удалена в другом окне): править нечего, окно уходит,
        // карта перечитается — для всех её уже нет.
        dialogRef.current?.close();
        onDeleted?.();
        return;
      }
      if (result.kind === "fields") {
        setFieldIssues(result.errors.map(({ field, reason }) => ({ field, reason })));
        setFormError("invalid");
        return;
      }
      setFormError("unavailable");
      return;
    }

    const result = await sendProposal(
      payload,
      photo,
      // Время считается от открытия формы, а не от клика: медленная сеть в счёт не идёт.
      { elapsedMs: Date.now() - (openedAtRef.current ?? Date.now()), website },
    );
    setIsSending(false);

    if (result.ok) {
      dialogRef.current?.close();
      onSubmitted();
      return;
    }
    if (result.kind === "limit" || result.kind === "unavailable") {
      setFormError(result.kind);
      return;
    }
    // Сервер отказал по полям: каждая ошибка показывается у своего поля, над кнопкой — общая.
    setFieldIssues(result.errors.map(({ field, reason }) => ({ field, reason })));
    setFormError("invalid");
  };

  /** «Отмена» в подтверждении удаления: возврат к обычному виду формы; фокус кнопке
   *  «Удалить» вернёт эффект — она перемонтируется вместе с этим ответом setState. */
  const cancelDelete = () => {
    setIsConfirmingDelete(false);
  };

  const handleDelete = async () => {
    if (!editing || isDeleting) {
      return;
    }
    setIsDeleting(true);
    const result = await removeSite(editing.id);
    setIsDeleting(false);

    if (result.ok) {
      dialogRef.current?.close();
      onDeleted?.();
      return;
    }
    if (result.kind === "unauthorized") {
      // Сессия истекла: серверная проверка cookie вернёт форму входа (как у очереди).
      router.refresh();
      return;
    }
    if (result.kind === "not_found") {
      // Площадку уже удалили в другом окне: для карты её больше нет — ведём себя так же.
      dialogRef.current?.close();
      onDeleted?.();
      return;
    }
    setFormError("unavailable");
  };

  // Ошибка точки — из двух источников: отказ сервера по своему коду и точка вне города.
  const locationReason: ProposalFieldReason | undefined = pointOutsideCity
    ? "outside_city"
    : reasonOf("location");

  const renderFieldError = (field: ProposalField, reason = reasonOf(field)) => {
    if (!reason) {
      return null;
    }
    return (
      <p className={styles.fieldError} id={errorId(field)} data-testid={`proposal-error-${field}`}>
        {reasonText(reason)}
      </p>
    );
  };

  const isInvalid = (field: ProposalField) =>
    field === "location" ? locationReason !== undefined : reasonOf(field) !== undefined;

  return (
    <dialog
      ref={dialogRef}
      className={`${styles.modal} ${styles.modalPinned}`}
      aria-labelledby={titleId}
      data-testid="proposal-form"
      onCancel={(event) => {
        // Esc закрываем через состояние приложения, а не сам элемент.
        event.preventDefault();
        close();
      }}
    >
      <form className={styles.form} onSubmit={handleSubmit} noValidate aria-busy={isSending}>
        <button
          type="button"
          className={`${styles.closeButton} ${styles.modalClose}`}
          aria-label={messages["map.close"]}
          onClick={close}
          disabled={isSending}
        >
          ×
        </button>

        {/* Поля прокручиваются, низ формы с кнопкой отправки закреплён. */}
        <div className={`${styles.modalBody} ${styles.formBody}`}>
          <h2 id={titleId} className={styles.modalTitle}>
            {titleText}
          </h2>
          <p className={styles.formLead}>{hintText}</p>
          {/* Площадка из OSM: правку переносят в OSM руками (ADR 0005 §2) —
              ссылка на объект должна быть под рукой у админа, не только у гостя. */}
          {editing?.externalId && (
            <p className={styles.fieldNote}>
              <a
                href={osmObjectUrl(editing.externalId)}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="edit-osm-link"
                className={styles.textLink}
              >
                {messages["map.details.openInOsm"]}
              </a>
            </p>
          )}

          <div className={styles.field}>
            <label className={styles.fieldLabel} htmlFor={nameId}>
              {messages["form.name"]}
            </label>
            <input
              ref={nameRef}
              id={nameId}
              className={styles.input}
              data-testid="proposal-name"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                clearFieldIssue("name");
              }}
              onKeyDown={keepEnterInField}
              placeholder={messages["form.namePlaceholder"]}
              maxLength={SITE_LIMITS.name}
              autoComplete="off"
              required
              aria-invalid={isInvalid("name")}
              aria-describedby={isInvalid("name") ? errorId("name") : undefined}
            />
            {renderFieldError("name")}
          </div>

          <div className={styles.field}>
            <label className={styles.fieldLabel} htmlFor={`${fieldId}-description`}>
              {messages["form.description"]}
            </label>
            <textarea
              id={`${fieldId}-description`}
              className={styles.input}
              data-testid="proposal-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder={messages["form.descriptionPlaceholder"]}
              maxLength={SITE_LIMITS.description}
              rows={3}
            />
          </div>

          <div className={styles.field}>
            <div className={styles.fieldLabel} id={photoLabelId}>
              {messages["form.photo"]}
            </div>
            {photo ? (
              <div className={styles.photoPicked}>
                <PhotoIcon />
                <span className={styles.photoName}>{photo.name}</span>
                <button
                  type="button"
                  className={styles.photoRemove}
                  onClick={removePhoto}
                  data-testid="proposal-photo-remove"
                >
                  {messages["form.photoRemove"]}
                </button>
              </div>
            ) : editing?.photoId && !isPhotoRemoved ? (
              /* Текущее фото площадки: опубликованное фото публично, поэтому превью —
                 тем же адресом, что и окно «Подробнее» (ADR 0011 §4). */
              <div className={styles.photoPicked}>
                {/* eslint-disable-next-line @next/next/no-img-element -- уже перекодировано в WebP при приёме (ADR 0006) */}
                <img
                  src={`/api/photos/${editing.photoId}`}
                  alt={messages["admin.sites.currentPhoto"]}
                  className={styles.photoThumb}
                  data-testid="site-photo-preview"
                />
                <span className={styles.photoName}>{messages["admin.sites.currentPhoto"]}</span>
                <button
                  type="button"
                  className={styles.photoRemove}
                  onClick={() => fileRef.current?.click()}
                  data-testid="site-photo-replace"
                >
                  {messages["admin.sites.replacePhoto"]}
                </button>
                <button
                  type="button"
                  className={styles.photoRemove}
                  onClick={removeCurrentPhoto}
                  data-testid="site-photo-remove"
                >
                  {messages["form.photoRemove"]}
                </button>
              </div>
            ) : (
              <button
                type="button"
                className={styles.photoPick}
                onClick={() => fileRef.current?.click()}
                aria-describedby={[photoLabelId, isInvalid("photo") ? errorId("photo") : ""]
                  .filter(Boolean)
                  .join(" ")}
                data-testid="proposal-photo-pick"
              >
                <PhotoIcon />
                {messages["form.photoPick"]}
              </button>
            )}
            {/* Само поле скрыто: доступная кнопка одна — «Загрузить фото». */}
            <input
              ref={fileRef}
              type="file"
              className={styles.fileInput}
              accept="image/jpeg,image/png,image/webp"
              onChange={handlePhoto}
              tabIndex={-1}
              data-testid="proposal-photo-input"
            />
            <p className={styles.fieldNote}>{messages["form.photoRule"]}</p>
            {renderFieldError("photo")}
          </div>

          <div className={styles.field}>
            <label className={styles.fieldLabel} htmlFor={addressId}>
              {messages["form.address"]}
            </label>
            <input
              id={addressId}
              className={styles.input}
              data-testid="proposal-address"
              value={addressValue}
              onChange={(event) => setAddress(event.target.value)}
              onKeyDown={keepEnterInField}
              placeholder={messages["form.addressPlaceholder"]}
              maxLength={SITE_LIMITS.address}
              autoComplete="off"
            />
            {/* Автоопределение не блокирует поле: приглушённая строка, без live-региона. */}
            {isAddressLooking && (
              <p className={styles.fieldNote} data-testid="address-looking">
                {messages["form.addressLooking"]}
              </p>
            )}
          </div>

          <div className={styles.field}>
            <div className={styles.fieldLabel} id={pointLabelId}>
              {messages["form.pointLabel"]}
            </div>
            <button
              ref={pointRef}
              type="button"
              className={
                hasPoint ? `${styles.pointButton} ${styles.pointButtonPicked}` : styles.pointButton
              }
              aria-describedby={[pointLabelId, isInvalid("location") ? errorId("location") : ""]
                .filter(Boolean)
                .join(" ")}
              onClick={handlePickPoint}
              data-testid="proposal-point"
            >
              <MapPinIcon />
              {hasPoint
                ? pointMoved
                  ? messages["form.pointPicked"]
                  : editing
                    ? messages["admin.sites.movePoint"]
                    : messages["form.pointPicked"]
                : messages["form.point"]}
            </button>
            {renderFieldError("location", locationReason)}
            {/* Подсказка о возможном дубле не блокирует отправку: рядом бывает и вторая площадка. */}
            {duplicate && !pointOutsideCity && (
              <p className={styles.fieldNote} data-testid="proposal-duplicate-hint">
                {formatMessage("form.duplicateHint", {
                  name: duplicate.name ?? messages["app.noName"],
                  meters: Math.max(1, Math.round(duplicate.distanceMeters)),
                })}
              </p>
            )}
          </div>

          <div className={styles.field}>
            <div className={styles.fieldLabel} id={equipmentLabelId}>
              {messages["form.equipment"]}
            </div>
            <div className={styles.chips} role="group" aria-labelledby={equipmentLabelId}>
              {EQUIPMENT_VALUES.map((value) => (
                <button
                  key={value}
                  type="button"
                  className={styles.chipToggle}
                  aria-pressed={equipment.includes(value)}
                  onClick={() => toggleEquipment(value)}
                >
                  {equipmentLabel(value)}
                </button>
              ))}
            </div>
            {renderFieldError("equipment")}
          </div>

          {/* Ловушка для скриптов: человек поля не видит и не заполняет (ADR 0008).
              Админские маршруты её не проверяют — в них поля нет вовсе. */}
          {mode === "guest" && (
            <input
              type="text"
              name={PROPOSAL_RULES.honeypotField}
              className={styles.srOnly}
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              data-testid="proposal-website"
              value={website}
              onChange={(event) => setWebsite(event.target.value)}
            />
          )}

        </div>

        <div className={styles.formFooter}>
          <div className={styles.formMessage}>
            {formError ? (
              <p role="alert" className={styles.formError} data-testid="proposal-form-error">
                {formErrorText(formError)}
              </p>
            ) : (
              showRequiredHint && (
                <p data-testid="proposal-hint">{messages["form.requiredHint"]}</p>
              )
            )}
          </div>
          {/* Согласие — только гостевой форме: администратор — владелец проекта (ADR 0012 §6). */}
          {mode === "guest" && (
            <p className={styles.fieldNote} data-testid="form-legal-note">
              {messages["form.legalNote"]}{" "}
              <Link href="/terms">{messages["form.legalTerms"]}</Link>
              {" и "}
              <Link href="/privacy">{messages["form.legalPrivacy"]}</Link>.
            </p>
          )}
          <div className={styles.formActions}>
            {/* Режим редактирования: слева внизу удаление с подтверждением (спецификация 0004). */}
            {editing &&
              (isConfirmingDelete ? (
                <div className={styles.siteDeleteConfirm} data-testid="site-delete-confirm">
                  <span>{messages["admin.sites.deleteConfirm"]}</span>
                  <button
                    ref={deleteCancelRef}
                    type="button"
                    className={styles.deleteCancelButton}
                    onClick={cancelDelete}
                    data-testid="site-delete-cancel"
                  >
                    {messages["admin.sites.deleteCancel"]}
                  </button>
                  <button
                    type="button"
                    className={styles.deleteConfirmButton}
                    onClick={handleDelete}
                    disabled={isDeleting}
                    data-testid="site-delete-confirm-button"
                  >
                    {messages["admin.sites.delete"]}
                  </button>
                </div>
              ) : (
                <button
                  ref={deleteButtonRef}
                  type="button"
                  className={styles.siteDeleteButton}
                  onClick={() => setIsConfirmingDelete(true)}
                  data-testid="site-delete"
                >
                  {messages["admin.sites.delete"]}
                </button>
              ))}
            <button
              type="submit"
              className={styles.primaryButton}
              disabled={!canSubmit}
              data-testid="proposal-submit"
            >
              {submitText}
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}
