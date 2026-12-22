import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DbService, type QueryExecutor } from '../db/db.service';
import { iso, num } from '../common/http';

export const CUSTOM_FIELD_ENTITIES = ['product', 'customer'] as const;
export const CUSTOM_FIELD_TYPES = ['text', 'number', 'boolean', 'select'] as const;

export type CustomFieldEntity = (typeof CUSTOM_FIELD_ENTITIES)[number];
export type CustomFieldType = (typeof CUSTOM_FIELD_TYPES)[number];
export type CustomFieldValues = Record<string, string | number | boolean>;

interface CustomFieldRow {
  id: number;
  entity: string;
  key: string;
  label: string;
  type: string;
  required: boolean;
  options: string;
  is_public: boolean;
  position: number;
  created_at: string | Date;
}

export interface CustomFieldInput {
  entity?: string;
  key?: string;
  label?: string;
  type?: string;
  required?: boolean;
  options?: string[];
  isPublic?: boolean;
  position?: number;
}

/**
 * Operator-defined fields for products and customers. Facets stay the right
 * tool for filterable catalogue attributes; custom fields cover one-off
 * metadata such as warranty length that should not become a facet.
 */
@Injectable()
export class CustomFieldsService {
  constructor(private readonly db: DbService) {}

  private parseOptions(raw: unknown): string[] {
    if (Array.isArray(raw)) return raw.map((item) => String(item)).filter(Boolean);
    try {
      const parsed = JSON.parse(String(raw ?? '[]'));
      return Array.isArray(parsed) ? parsed.map((item) => String(item)).filter(Boolean) : [];
    } catch {
      return [];
    }
  }

  private map(row: CustomFieldRow) {
    return {
      id: num(row.id),
      entity: row.entity,
      key: row.key,
      label: row.label,
      type: row.type,
      required: Boolean(row.required),
      options: this.parseOptions(row.options),
      public: Boolean(row.is_public),
      position: num(row.position),
      createdAt: iso(row.created_at),
    };
  }

  async list(entity?: string) {
    const filter = entity && CUSTOM_FIELD_ENTITIES.includes(entity as CustomFieldEntity) ? entity : null;
    const rows = await this.db.query<CustomFieldRow>(
      `SELECT * FROM custom_field_def ${filter ? 'WHERE entity = $1' : ''}
       ORDER BY entity ASC, position ASC, id ASC`,
      filter ? [filter] : [],
    );
    return { items: rows.map((row) => this.map(row)), entities: CUSTOM_FIELD_ENTITIES, types: CUSTOM_FIELD_TYPES };
  }

  private assertEntity(value: string): CustomFieldEntity {
    if (!CUSTOM_FIELD_ENTITIES.includes(value as CustomFieldEntity)) {
      throw new BadRequestException(`Unknown custom field entity: ${value}`);
    }
    return value as CustomFieldEntity;
  }

  private assertType(value: string): CustomFieldType {
    if (!CUSTOM_FIELD_TYPES.includes(value as CustomFieldType)) {
      throw new BadRequestException(`Unknown custom field type: ${value}`);
    }
    return value as CustomFieldType;
  }

  async create(dto: CustomFieldInput) {
    const entity = this.assertEntity(String(dto.entity ?? 'product'));
    const key = String(dto.key ?? '').trim().toLowerCase();
    if (!/^[a-z][a-z0-9_]*$/.test(key)) {
      throw new BadRequestException('A field key must start with a letter and use letters, numbers or underscores');
    }
    const duplicate = await this.db.queryOne(
      'SELECT id FROM custom_field_def WHERE entity = $1 AND key = $2',
      [entity, key],
    );
    if (duplicate) throw new ConflictException(`A ${entity} field with key "${key}" already exists`);
    const type = this.assertType(String(dto.type ?? 'text'));
    const label = String(dto.label ?? '').trim();
    if (!label) throw new BadRequestException('A field label is required');
    const options = [...new Set((dto.options ?? []).map((option) => String(option).trim()).filter(Boolean))];
    if (type === 'select' && options.length === 0) {
      throw new BadRequestException('A select field needs at least one option');
    }
    const row = await this.db.queryOne<CustomFieldRow>(
      `INSERT INTO custom_field_def (entity, key, label, type, required, options, is_public, position)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
      [
        entity,
        key,
        label,
        type,
        dto.required ?? false,
        JSON.stringify(options),
        dto.isPublic ?? false,
        dto.position ?? 0,
      ],
    );
    return this.map(row!);
  }

  async update(id: number, dto: Omit<CustomFieldInput, 'entity' | 'key'>) {
    const existing = await this.db.queryOne<CustomFieldRow>(
      'SELECT * FROM custom_field_def WHERE id = $1',
      [id],
    );
    if (!existing) throw new NotFoundException('Custom field not found');
    const sets: string[] = [];
    const args: unknown[] = [];
    const assign = (column: string, value: unknown) => {
      args.push(value);
      sets.push(`${column} = $${args.length}`);
    };
    if (dto.label !== undefined) {
      const label = String(dto.label).trim();
      if (!label) throw new BadRequestException('A field label is required');
      assign('label', label);
    }
    if (dto.type !== undefined) {
      const type = this.assertType(String(dto.type));
      const options = dto.options
        ? dto.options
        : this.parseOptions(existing.options);
      if (type === 'select' && options.length === 0) {
        throw new BadRequestException('A select field needs at least one option');
      }
      assign('type', type);
    }
    if (dto.required !== undefined) assign('required', dto.required);
    if (dto.options !== undefined) {
      const options = [...new Set(dto.options.map((option) => String(option).trim()).filter(Boolean))];
      const type = String(dto.type ?? existing.type);
      if (type === 'select' && options.length === 0) {
        throw new BadRequestException('A select field needs at least one option');
      }
      assign('options', JSON.stringify(options));
    }
    if (dto.isPublic !== undefined) assign('is_public', dto.isPublic);
    if (dto.position !== undefined) assign('position', dto.position);
    if (sets.length > 0) {
      args.push(id);
      await this.db.query(
        `UPDATE custom_field_def SET ${sets.join(', ')}, updated_at = now() WHERE id = $${args.length}`,
        args,
      );
    }
    const row = await this.db.queryOne<CustomFieldRow>('SELECT * FROM custom_field_def WHERE id = $1', [id]);
    return this.map(row!);
  }

  async remove(id: number) {
    const existing = await this.db.queryOne<CustomFieldRow>(
      'SELECT * FROM custom_field_def WHERE id = $1',
      [id],
    );
    if (!existing) throw new NotFoundException('Custom field not found');
    await this.db.transaction(async (query) => {
      await query('DELETE FROM custom_field_value WHERE entity = $1 AND key = $2', [
        existing.entity,
        existing.key,
      ]);
      await query('DELETE FROM custom_field_def WHERE id = $1', [id]);
    });
    return { ok: true };
  }

  private async definitions(entity: string): Promise<CustomFieldRow[]> {
    return this.db.query<CustomFieldRow>(
      'SELECT * FROM custom_field_def WHERE entity = $1 ORDER BY position ASC, id ASC',
      [entity],
    );
  }

  /** All stored values for one entity, typed according to its definition. */
  async valuesFor(entity: string, entityId: number, publicOnly = false): Promise<CustomFieldValues> {
    const definitions = await this.definitions(entity);
    if (definitions.length === 0) return {};
    const visible = publicOnly ? definitions.filter((definition) => definition.is_public) : definitions;
    if (visible.length === 0) return {};
    const rows = await this.db.query<{ key: string; value: unknown }>(
      'SELECT key, value FROM custom_field_value WHERE entity = $1 AND entity_id = $2',
      [entity, entityId],
    );
    const stored = new Map(rows.map((row) => [row.key, row.value]));
    const result: CustomFieldValues = {};
    for (const definition of visible) {
      if (!stored.has(definition.key)) continue;
      result[definition.key] = stored.get(definition.key) as string | number | boolean;
    }
    return result;
  }

  /**
   * Validates and persists a submitted custom-field payload. Only definitions
   * for the entity are accepted, required fields must be filled, and select
   * values must come from the configured options.
   */
  async saveValues(
    query: QueryExecutor,
    entity: string,
    entityId: number,
    input: Record<string, unknown> | undefined,
  ): Promise<void> {
    if (input === undefined) return;
    const definitions = (await query(
      'SELECT * FROM custom_field_def WHERE entity = $1 ORDER BY position ASC, id ASC',
      [entity],
    )) as unknown as CustomFieldRow[];
    const byKey = new Map(definitions.map((definition) => [definition.key, definition]));
    for (const key of Object.keys(input)) {
      if (!byKey.has(key)) throw new BadRequestException(`Unknown custom field: ${key}`);
    }

    for (const definition of definitions) {
      const provided = Object.prototype.hasOwnProperty.call(input, definition.key);
      const raw = provided ? input[definition.key] : undefined;
      const empty = raw === undefined || raw === null || raw === '';
      if (empty) {
        if (definition.required) {
          throw new BadRequestException(`"${definition.label}" is required`);
        }
        if (provided) {
          await query('DELETE FROM custom_field_value WHERE entity = $1 AND entity_id = $2 AND key = $3', [
            entity,
            entityId,
            definition.key,
          ]);
        }
        continue;
      }

      let value: string | number | boolean;
      if (definition.type === 'text') {
        value = String(raw);
      } else if (definition.type === 'number') {
        const numeric = typeof raw === 'number' ? raw : Number(raw);
        if (!Number.isFinite(numeric)) {
          throw new BadRequestException(`"${definition.label}" must be a number`);
        }
        value = numeric;
      } else if (definition.type === 'boolean') {
        if (typeof raw !== 'boolean') {
          throw new BadRequestException(`"${definition.label}" must be true or false`);
        }
        value = raw;
      } else {
        const option = String(raw);
        if (!this.parseOptions(definition.options).includes(option)) {
          throw new BadRequestException(`"${definition.label}" must be one of its configured options`);
        }
        value = option;
      }

      await query(
        `INSERT INTO custom_field_value (entity, entity_id, key, value)
         VALUES ($1, $2, $3, $4::jsonb)
         ON CONFLICT (entity, entity_id, key)
         DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
        [entity, entityId, definition.key, JSON.stringify(value)],
      );
    }
  }
}
