import type { ReactNode } from "react";

function inlineNodes(value: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = /<b>([\s\S]*?)<\/b>/gi;
  let cursor = 0;
  let match = pattern.exec(value);
  while (match) {
    if (match.index > cursor) nodes.push(value.slice(cursor, match.index));
    nodes.push(<b key={`b-${match.index}`}>{match[1]}</b>);
    cursor = match.index + match[0].length;
    match = pattern.exec(value);
  }
  if (cursor < value.length) nodes.push(value.slice(cursor));
  return nodes.length ? nodes : [value];
}

export function renderBody(body: string[]): ReactNode[] {
  return body.map((segment, index) => {
    if (segment.startsWith("h:")) return <h2 key={index}>{segment.slice(2)}</h2>;
    if (segment.startsWith("l:")) {
      return (
        <ul key={index}>
          {segment.slice(2).split("|").map((item, itemIndex) => (
            <li key={itemIndex}>{inlineNodes(item)}</li>
          ))}
        </ul>
      );
    }
    if (segment.startsWith("n:")) return <div className="note" key={index}>{inlineNodes(segment.slice(2))}</div>;
    return <p key={index}>{inlineNodes(segment)}</p>;
  });
}
