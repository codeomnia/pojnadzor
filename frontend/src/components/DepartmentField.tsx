import { useAuth } from '@/hooks/useAuth';
import { DEPARTMENTS } from '@/types';

/**
 * Department selector shown on "new record" forms.
 * Inspectors can only add records to their own department (RLS rule), while
 * heads/admins can choose any department.
 */
export function DepartmentField({ isNew = true }: { isNew?: boolean }) {
  const { profile } = useAuth();
  if (!isNew) return null;

  const locked = profile?.role === 'inspector' && !!profile?.department;

  return (
    <div className="space-y-2">
      <label className="label !mb-0">Подразделение</label>
      {locked ? (
        <>
          <input type="hidden" name="department" value={profile!.department!} />
          <input
            value={profile!.department!}
            disabled
            className="input-field cursor-not-allowed opacity-70"
          />
        </>
      ) : (
        <select
          name="department"
          defaultValue={profile?.department || DEPARTMENTS[0]}
          className="input-field"
        >
          {DEPARTMENTS.map((d) => (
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
