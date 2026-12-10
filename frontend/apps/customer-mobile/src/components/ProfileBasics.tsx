import { Text, View } from "react-native";
import type { Gender } from "../api/types";
import { useI18n } from "../i18n";
import { colors } from "../theme";
import { Chip, Field } from "../ui";

export type ProfileBasicsValue = { name: string; birthday: string; gender: Gender | "" };

const GENDERS: Gender[] = ["male", "female", "other"];

/** "ddmmyyyy" digits shown as "dd/mm/yyyy" while the user types. */
export function maskBirthday(value: string) {
  const digits = value.replace(/\D/g, "").slice(0, 8);
  return [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean).join("/");
}

/** "dd/mm/yyyy" → "yyyy-mm-dd" when it is a real date between 1900 and today, else "". */
export function isoBirthday(value: string) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value.trim());
  if (!m) return "";
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return "";
  if (y < 1900 || date.getTime() > Date.now()) return "";
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** "yyyy-mm-dd" from the API → "dd/mm/yyyy" for the field. */
export function displayBirthday(value?: string | null) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ""));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
}

export const isGender = (value: unknown): value is Gender => GENDERS.includes(value as Gender);

export const profileBasicsComplete = (value: ProfileBasicsValue) =>
  Boolean(value.name.trim() && isoBirthday(value.birthday) && value.gender);

/** Name, date of birth and gender: asked after a phone sign-in and editable on the profile screen. */
export function ProfileBasicsFields({ value, onChange, autoFocus }: { value: ProfileBasicsValue; onChange: (next: ProfileBasicsValue) => void; autoFocus?: boolean }) {
  const { t } = useI18n();
  const genderLabel = (gender: Gender) => (gender === "male" ? t.profile.male : gender === "female" ? t.profile.female : t.profile.otherGender);
  return (
    <View style={{ gap: 12 }}>
      <Field label={t.profile.fullName} value={value.name} onChangeText={(name) => onChange({ ...value, name })} autoComplete="name" textContentType="name" autoFocus={autoFocus} />
      <Field
        label={t.profile.birthday}
        value={value.birthday}
        onChangeText={(birthday) => onChange({ ...value, birthday: maskBirthday(birthday) })}
        keyboardType="number-pad"
        autoComplete="birthdate-full"
        placeholder={t.profile.birthdayPlaceholder}
        maxLength={10}
      />
      <View style={{ gap: 8 }}>
        <Text style={{ fontSize: 13, color: colors.ink }}>{t.profile.gender}</Text>
        <View style={{ flexDirection: "row", gap: 8 }} accessibilityRole="radiogroup">
          {GENDERS.map((gender) => (
            <Chip key={gender} label={genderLabel(gender)} active={value.gender === gender} onPress={() => onChange({ ...value, gender })} />
          ))}
        </View>
      </View>
    </View>
  );
}
