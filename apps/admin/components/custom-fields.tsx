'use client';

import { Field, Input, Select, Switch } from '@/components/ui';
import { useI18n } from '@/lib/i18n';
import type { CustomFieldDef, CustomFieldValues } from '@/lib/types';

interface CustomFieldInputsProps {
  definitions: CustomFieldDef[];
  values: CustomFieldValues;
  onChange: (key: string, value: string | number | boolean) => void;
}

/** Renders the dynamic form for operator-defined product/customer fields. */
export function CustomFieldInputs({ definitions, values, onChange }: CustomFieldInputsProps) {
  const { t } = useI18n();

  if (definitions.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-line px-3 py-4 text-center text-[12px] text-muted">
        {t('No custom fields are defined for this entity yet.')}
      </p>
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {definitions.map((definition) => {
        const value = values[definition.key];
        return (
          <Field
            key={definition.id}
            label={definition.label}
            hint={definition.required ? t('Required') : definition.key}
          >
            {definition.type === 'boolean' ? (
              <Switch
                checked={Boolean(value)}
                onChange={(checked) => onChange(definition.key, checked)}
              />
            ) : definition.type === 'select' ? (
              <Select
                value={String(value ?? '')}
                onChange={(event) => onChange(definition.key, event.target.value)}
              >
                <option value="">{t('Select an option')}</option>
                {definition.options.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </Select>
            ) : (
              <Input
                type={definition.type === 'number' ? 'number' : 'text'}
                value={String(value ?? '')}
                onChange={(event) => onChange(definition.key, event.target.value)}
              />
            )}
          </Field>
        );
      })}
    </div>
  );
}
