FEAT-9016 Catalog stamp coverage

- Catalog consumption
    - Open and cache
        * <P1> First-open consumption shows a stamp
            - Applies to: Library-Report/consumption
                - Open the catalog item the first time
                    - The stamp is a valid timestamp
        * <P1> Cache revisit keeps the same stamp
            - Applies to: Library-Report/consumption
                - Reopen the catalog item from cache
                    - The stamp matches the first-open value
    - Manipulation
        * <P1> Filter manipulation updates the consumption grid
            - Applies to: Library-Report/consumption
                - Change a filter on the catalog item
                    - The grid changes and the stamp stays a valid timestamp
        * <P1> Page-by manipulation updates the consumption grid
            - Applies to: Library-Report/consumption
                - Change a page-by on the catalog item
                    - The grid pages and the stamp stays a valid timestamp
        * <P1> Subset cube timestamp remains valid
            - Applies to: Library-Report/consumption
                - Open a subset cube catalog item
                    - The cube timestamp is a valid timestamp
- Catalog authoring
    - Filter round trip
        * <P1> Authoring filter alteration and consumption round trip
            - Applies to: Library-Report/authoring; Library-Report/consumption
                - Alter a filter in authoring and execute
                    - The grid changes and Last Updated remains a valid timestamp
