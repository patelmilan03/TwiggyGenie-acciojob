import type { GroupView } from "@/lib/commerce/group";

export function GroupList({ group }: { group: GroupView }) {
  if (group.items.length === 0) return null;
  return (
    <ul aria-label="Added by friends" className="mt-3 space-y-1 text-sm">
      {group.items.map((item, i) => (
        <li key={i}>
          <strong>{item.guest_name}</strong> added {item.quantity} × {item.dish_name}, spice {item.spice_level}
        </li>
      ))}
    </ul>
  );
}
