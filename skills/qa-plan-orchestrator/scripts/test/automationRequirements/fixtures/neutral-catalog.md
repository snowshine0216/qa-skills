FEAT-1 Catalog stamp plan

- Catalog consumption
    - First open
        * <P1> First open shows a stamp
            - Applies to: Library-Report/consumption
            - Fixture: FX_CatalogStamp
            - Requires fixture capabilities: stamp-visible
            - Risk refs: risk_7e3f2a1c
            - Open the item the first time
                - The stamp is a valid timestamp
- Catalog contracts
    - API
        * <P1> Stamp contract remains compatible through the API
            - Route: api
                - Read the saved catalog item
                    - The response retains the stamp
- Out of scope
    - Explanation stubs
        * <P2> GitHub alias is not an executable scenario
            - Applies to: Library-Report/consumption
                - Mention the alias
                    - The alias stays documentary
