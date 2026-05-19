import { describe, test, expect } from 'vitest'
import { validateModel } from '../../src/engine/validator.js'
import { referenceModels } from '../../src/data/referenceModels.js'

describe('Reference Models Validation', () => {
  referenceModels.forEach(model => {
    test(`${model.name} validates with zero errors`, () => {
      const result = validateModel(model)
      expect(result.errors).toEqual([])
    })
  })
})
