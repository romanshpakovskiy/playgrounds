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
} from "@playgrounds/shared";
import { useRouter } from "next/navigation";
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

import { sendSite } from "@/app/lib/admin/sites";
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
 * площадку на проверку, администратор добавляет её сразу. Тексты и адрес отправки
 * зависят от режима, поля — одни и те же. Режим правки придёт в TASK-47.
 */
export type ProposalFormMode = "guest" | "adminAdd";

type ProposalFormProps = {
  /** Режим по умолчанию — гостевой: страница «/» своего поведения не меняет (ADR 0010 §3). */
  mode?: ProposalFormMode;
  /** Идёт выбор точки: окно закрыто, пока посетитель кликает по карте. */
  isPicking: boolean;
  /** Выбранная на карте точка. */
  point: Coordinate | null;
  /** Скрыть окно и выбрать точку кликом по карте. */
  onPickPoint: () => void;
  /** Заявка принята: окно закрывается, посетителя благодарит сообщение на карте. */
  onSubmitted: () => void;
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
 * Гостевый режим отправляет заявку на проверку, админский публикует сразу (ADR 0010).
 */
export function ProposalForm({
  mode = "guest",
  isPicking,
  point,
  onPickPoint,
  onSubmitted,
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

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  /** null — адрес не вводили; тогда в поле подставляется текст по выбранной точке. */
  const [address, setAddress] = useState<string | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [equipment, setEquipment] = useState<Equipment[]>([]);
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

  // Режим меняет только тексты и адрес отправки; поля и поведение окна — одни и те же.
  const isAdminAdd = mode === "adminAdd";
  const titleText = isAdminAdd ? messages["admin.sites.formTitle"] : messages["form.title"];
  const hintText = isAdminAdd ? messages["admin.sites.formHint"] : messages["form.hint"];
  const submitText = isAdminAdd ? messages["admin.sites.formSubmit"] : messages["form.submit"];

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
  const canSubmit = hasName && hasPoint && !pointOutsideCity && !isSending;
  // Подсказка о правилах видна, когда отправка недоступна, а заполнение уже начато: есть только
  // название или только точка.
  const showRequiredHint = hasName !== hasPoint;
  const addressValue = address ?? (hasPoint ? messages["form.pointAsAddress"] : "");

  const close = () => {
    // Пока заявка уходит, окно не закрывают: иначе посетитель не узнает результат и пришлёт снова.
    if (isSending) {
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
              {hasPoint ? messages["form.pointPicked"] : messages["form.point"]}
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
              Админский маршрут её не проверяет — в режиме adminAdd поля нет вовсе. */}
          {!isAdminAdd && (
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
          <div className={styles.formActions}>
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
