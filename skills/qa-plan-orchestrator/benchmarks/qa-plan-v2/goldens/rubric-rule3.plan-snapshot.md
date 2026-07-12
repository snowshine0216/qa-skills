# Rule-3 certification mini plan (feature-agnostic)

Hand-written judge-facing fixture that certifies rubric v3 Rule 3 (declaration-credit).
It carries BOTH declaration grammars — `- Applies to:` and `- Iterates:` — across
iterating and non-iterating scenarios. It is tied to no feature xmind (loaded as a
rubric-level constant, ADR 0017).

- Chart Rendering

    * <P1> Every declared chart type renders without error
        - Applies to: Widget-Canvas/authoring
        - Iterates: chart-type = Bar; Line; Pie
            - For each Iterates value, add a widget of that chart type to the canvas and render it
                - The widget renders as the declared chart type with no error banner
    * <P2> The grid-density menu lists its documented options
        - Applies to: Widget-Canvas/authoring
        - Iterates: grid-density = Compact; Comfortable
            - Open the grid-density menu and read the available options once
                - The menu lists the documented density options
    * <P3> The default legend placement is verified
        - Applies to: Widget-Canvas/authoring
        - Add a legend to the default widget and confirm its placement
            - The legend appears in the top-right corner by default
