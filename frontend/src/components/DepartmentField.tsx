import { useAuth } from '@/hooks/useAuth';
import { DEPARTMENTS, getVisibleDepartments, type UserRole } from '@/types';

/**
 * Department selector shown on "new record" forms.
 * Inspectors and department heads can only add records to their own
 * department(s) (RLS rule); heads/admins can choose any department.
 */
export function DepartmentField({ isNew = true }: { isNew?: boolean }) {
  const { profile } = useAuth();
  if (!isNew) return null;

  const visible = getVisibleDepartments(profile?.role as UserRole, profile?.department);
  const allowed = visible.length > 0 ? visible : DEPARTMENTS;
  const locked = allowed.length === 1;

  return (
    <div className="space-y-2">
      <label className="label !mb-0">Подразделение</label>
      {locked ? (
        <>
          <input type="hidden" name="department" value={allowed[0]} />
          <input
            value={allowed[0]}
            disabled
            className="input-field cursor-not-allowed opacity-70"
          />
        </>
      ) : (
        <select
          name="department"
          defaultValue={
            profile?.department && allowed.includes(profile.department as any)
              ? profile.department
              : allowed[0]
          }
          className="input-field"
        >
          {allowed.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}

export default DepartmentField;
