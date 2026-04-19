.DEFAULT_GOAL := help

.PHONY: help install test test-vitest test-bash test-watch

help: ## Show available targets
	@echo "qa-skills developer workflow"
	@echo ""
	@echo "Usage: make <target>"
	@echo ""
	@awk 'BEGIN {FS = ":.*##"} /^[a-zA-Z_-]+:.*##/ { printf "  %-16s %s\n", $$1, $$2 }' $(MAKEFILE_LIST)

install: ## Install npm dependencies
	npm install

test: ## Run all tests (vitest + bash)
	npm test

test-vitest: ## Run only vitest (JavaScript) tests
	npm run test:vitest

test-bash: ## Run only bash (bats) tests
	npm run test:bash

test-watch: ## Run vitest in watch mode
	npm run test:watch
