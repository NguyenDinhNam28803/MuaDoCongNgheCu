"use client";

/**
 * Ô sắp xếp của /may. Gắn vào form lọc qua thuộc tính `form`, đổi là gửi form ngay.
 * Không có JS: hiện thêm nút "Xếp" để gửi tay.
 */
export function SortSelect({ form, value, options }: { form: string; value: string; options: Record<string, string> }) {
  return (
    <label className="flex items-center gap-2 text-sm font-semibold">
      <span className="max-lg:sr-only">Sắp xếp</span>
      <select
        name="sort"
        form={form}
        defaultValue={value}
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
        className="h-11 w-full rounded-xl border-[1.5px] border-input bg-card px-3 text-sm font-semibold text-foreground lg:w-auto"
      >
        {Object.entries(options).map(([v, label]) => (
          <option key={v} value={v}>
            {label}
          </option>
        ))}
      </select>
      <noscript>
        <button type="submit" form={form} className="h-11 rounded-xl bg-ink px-4 text-sm font-bold text-white">
          Xếp
        </button>
      </noscript>
    </label>
  );
}
