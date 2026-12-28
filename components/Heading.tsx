export default function Heading({ title }: { title: string }) {
    return <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-foreground">{title}</h1>;
}
